#include "ufbx.h"

#include <emscripten.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// The worker owns one scene. The output is aligned, little-endian and consumed by src/ufbx.ts.
static ufbx_scene *scene;
static struct {
    uint8_t *data;
    size_t size, capacity;
} packet;
static char message[1024];
static size_t reduced_weights, static_stacks, non_mesh_nodes, extra_color_sets;
static size_t property_animation, unsupported_textures, complex_materials;

static bool fail(const char *text)
{
    if (!message[0]) snprintf(message, sizeof(message), "%s", text);
    return false;
}

static bool fail_ufbx(const ufbx_error *error)
{
    if (!message[0]) ufbx_format_error(message, sizeof(message), error);
    return false;
}

static void put(const void *data, size_t size)
{
    if (!size || message[0]) return;
    if (size > 512u * 1024u * 1024u - packet.size) {
        fail("Scene data exceeds 512 MiB");
        return;
    }
    size_t end = packet.size + size;
    if (end > packet.capacity) {
        size_t capacity = packet.capacity ? packet.capacity + packet.capacity / 2 : 65536;
        if (capacity < end) capacity = end;
        void *next = realloc(packet.data, capacity);
        if (!next) {
            fail("Out of memory while packing scene data");
            return;
        }
        packet.data = next;
        packet.capacity = capacity;
    }
    memcpy(packet.data + packet.size, data, size);
    packet.size = end;
}

static void put_u32(uint32_t value) { put(&value, sizeof(value)); }
static void put_f32(float value) { put(&value, sizeof(value)); }

static void replace_u32(size_t offset, uint32_t value)
{
    if (!message[0]) memcpy(packet.data + offset, &value, sizeof(value));
}

static void put_blob(const void *data, size_t size)
{
    put_u32(size);
    put(data, size);
    uint32_t zero = 0;
    put(&zero, (4 - (size % 4)) % 4);
}

static void put_string(ufbx_string str) { put_blob(str.data, str.length); }

static void put_vec3(ufbx_vec3 v)
{
    const float values[] = { v.x, v.y, v.z };
    put(values, sizeof(values));
}

static void put_transform(ufbx_transform t)
{
    put_vec3(t.translation);
    const float rotation[] = { t.rotation.x, t.rotation.y, t.rotation.z, t.rotation.w };
    put(rotation, sizeof(rotation));
    put_vec3(t.scale);
}

static void write_nodes(void)
{
    bool *bones = calloc(scene->nodes.count, sizeof(bool));
    if (!bones) { fail("Out of memory while reading nodes"); return; }
    for (size_t i = 0; i < scene->skin_clusters.count; i++) {
        const ufbx_node *bone = scene->skin_clusters.data[i]->bone_node;
        if (bone) bones[bone->typed_id] = true;
    }

    put_u32(scene->nodes.count);
    for (size_t i = 0; i < scene->nodes.count; i++) {
        const ufbx_node *node = scene->nodes.data[i];
        if (node->inherit_mode != UFBX_INHERIT_MODE_NORMAL) {
            fail("Unsupported FBX scale inheritance after ufbx compensation");
            break;
        }
        non_mesh_nodes += node->all_attribs.count > 1 || node->light || node->camera ||
            node->attrib_type == UFBX_ELEMENT_NURBS_CURVE || node->attrib_type == UFBX_ELEMENT_NURBS_SURFACE ||
            node->attrib_type == UFBX_ELEMENT_NURBS_TRIM_SURFACE;
        put_string(node->name);
        put_u32(node->mesh ? node->mesh->typed_id : UFBX_NO_INDEX);
        put_u32((node->bone || bones[i] ? 1 : 0) | (node->visible ? 2 : 0) | (node->has_geometry_transform ? 4 : 0));
        put_transform(node->local_transform);
        if (node->has_geometry_transform) put_transform(node->geometry_transform);
        put_u32(node->children.count);
        for (size_t j = 0; j < node->children.count; j++) put_u32(node->children.data[j]->typed_id);
        put_u32(node->materials.count);
        for (size_t j = 0; j < node->materials.count; j++) put_u32(node->materials.data[j]->typed_id);
    }
    free(bones);
}

typedef struct { float joints[4], weights[4]; } skin_vertex;

static void write_skin(const ufbx_mesh *mesh, const ufbx_skin_deformer *skin, skin_vertex *vertices)
{
    put_u32(skin->clusters.count);
    for (size_t i = 0; i < skin->clusters.count; i++) {
        const ufbx_skin_cluster *cluster = skin->clusters.data[i];
        if (!cluster->bone_node) { fail("Skin cluster is missing its bone"); return; }
        put_u32(cluster->bone_node->typed_id);
        for (size_t j = 0; j < 12; j++) put_f32(cluster->geometry_to_bone.v[j]);
    }
    for (size_t i = 0; i < mesh->num_vertices; i++) {
        const ufbx_skin_vertex v = skin->vertices.data[i];
        if (v.dq_weight > 0.0 || skin->skinning_method == UFBX_SKINNING_METHOD_DUAL_QUATERNION) {
            fail("Active dual-quaternion skinning is unsupported");
            return;
        }
        size_t count = v.num_weights < 4 ? v.num_weights : 4;
        double total = 0.0;
        for (size_t j = 0; j < count; j++) {
            ufbx_skin_weight weight = skin->weights.data[v.weight_begin + j];
            vertices[i].joints[j] = weight.cluster_index;
            vertices[i].weights[j] = weight.weight;
            total += weight.weight;
        }
        if (total <= 0.0) {
            if (mesh->vertex_first_index.data[i] == UFBX_NO_INDEX) continue;
            fail("A used skin vertex has no positive weights");
            return;
        }
        for (size_t j = 0; j < count; j++) vertices[i].weights[j] /= total;
        if (v.num_weights > 4 && skin->weights.data[v.weight_begin + 4].weight > 0.0) reduced_weights++;
    }
}

static void write_mesh(const ufbx_mesh *mesh)
{
    if (mesh->blend_deformers.count || mesh->cache_deformers.count || mesh->skin_deformers.count > 1) {
        fail("Blend shapes, geometry caches and multiple skin deformers are unsupported");
        return;
    }
    const ufbx_skin_deformer *skin = mesh->skin_deformers.count ? mesh->skin_deformers.data[0] : NULL;
    bool tangent = mesh->vertex_tangent.exists && mesh->vertex_bitangent.exists;
    bool color = mesh->vertex_color.exists;
    if (mesh->color_sets.count > 1) extra_color_sets++;
    if (mesh->num_point_faces || mesh->num_line_faces) non_mesh_nodes++;
    size_t uv_count = mesh->uv_sets.count;
    size_t stride = 6 + uv_count * 2 + (tangent ? 4 : 0) + (color ? 4 : 0) + (skin ? 8 : 0);
    size_t max_indices = mesh->num_triangles * 3;
    if (stride > 512 || max_indices > (256u * 1024u * 1024u) / (stride * sizeof(float))) {
        fail("Mesh exceeds the prototype vertex buffer limit");
        return;
    }

    put_u32((tangent ? 1 : 0) | (color ? 2 : 0) | (skin ? 4 : 0));
    put_u32(uv_count);
    for (size_t i = 0; i < uv_count; i++) put_string(mesh->uv_sets.data[i].name);

    // Match the official viewer: triangulate by material part and deduplicate complete corners.
    size_t max_face_indices = mesh->max_face_triangles * 3;
    uint32_t *corners = malloc((max_face_indices + 1) * sizeof(uint32_t));
    uint32_t *indices = malloc((max_indices + 1) * sizeof(uint32_t));
    float *vertices = malloc((max_indices + 1) * stride * sizeof(float));
    skin_vertex *weights = skin ? calloc(mesh->num_vertices + 1, sizeof(skin_vertex)) : NULL;
    if (!corners || !indices || !vertices || (skin && !weights)) {
        fail("Out of memory while preparing mesh buffers");
        goto cleanup;
    }
    if (skin) write_skin(mesh, skin, weights);
    if (message[0]) goto cleanup;

    size_t part_count_at = packet.size;
    put_u32(0);
    uint32_t parts = 0;
    size_t count = 0;
    for (size_t p = 0; p < mesh->material_parts.count; p++) {
        const ufbx_mesh_part *part = &mesh->material_parts.data[p];
        size_t start = count;
        for (size_t f = 0; f < part->face_indices.count; f++) {
            uint32_t face = part->face_indices.data[f];
            if (mesh->face_hole.count && mesh->face_hole.data[face]) continue;
            size_t num_corners = ufbx_triangulate_face(corners, max_face_indices, mesh, mesh->faces.data[face]) * 3;
            for (size_t i = 0; i < num_corners; i++, count++) {
                uint32_t index = corners[i];
                float *out = vertices + count * stride;
                ufbx_vec3 position = ufbx_get_vertex_vec3(&mesh->vertex_position, index);
                ufbx_vec3 normal = ufbx_get_vertex_vec3(&mesh->vertex_normal, index);
                *out++ = position.x; *out++ = position.y; *out++ = position.z;
                *out++ = normal.x; *out++ = normal.y; *out++ = normal.z;
                for (size_t uv = 0; uv < uv_count; uv++) {
                    ufbx_vec2 value = ufbx_get_vertex_vec2(&mesh->uv_sets.data[uv].vertex_uv, index);
                    *out++ = value.x; *out++ = 1.0 - value.y;
                }
                if (tangent) {
                    ufbx_vec3 t = ufbx_get_vertex_vec3(&mesh->vertex_tangent, index);
                    ufbx_vec3 b = ufbx_get_vertex_vec3(&mesh->vertex_bitangent, index);
                    ufbx_vec3 cross = { normal.y*t.z - normal.z*t.y, normal.z*t.x - normal.x*t.z, normal.x*t.y - normal.y*t.x };
                    *out++ = t.x; *out++ = t.y; *out++ = t.z;
                    // The exported UVs use top-origin V, so the bitangent changes sign.
                    *out++ = cross.x*b.x + cross.y*b.y + cross.z*b.z < 0 ? 1.0f : -1.0f;
                }
                if (color) {
                    ufbx_vec4 value = ufbx_get_vertex_vec4(&mesh->vertex_color, index);
                    *out++ = value.x; *out++ = value.y; *out++ = value.z; *out++ = value.w;
                }
                if (skin) memcpy(out, &weights[mesh->vertex_indices.data[index]], sizeof(skin_vertex));
            }
        }
        if (start == count) continue;
        put_u32(start);
        put_u32(count - start);
        put_u32(part->index);
        parts++;
    }
    replace_u32(part_count_at, parts);

    size_t num_vertices = 0;
    if (count) {
        ufbx_vertex_stream stream = { vertices, count, stride * sizeof(float) };
        ufbx_error error;
        num_vertices = ufbx_generate_indices(&stream, 1, indices, count, NULL, &error);
        if (error.type != UFBX_ERROR_NONE) fail_ufbx(&error);
    }
    put_u32(num_vertices);
    put(vertices, num_vertices * stride * sizeof(float));
    put_u32(count);
    put(indices, count * sizeof(uint32_t));

cleanup:
    free(corners);
    free(indices);
    free(vertices);
    free(weights);
}

static void write_textures(void)
{
    put_u32(scene->texture_files.count);
    for (size_t i = 0; i < scene->texture_files.count; i++) {
        const ufbx_texture_file *file = &scene->texture_files.data[i];
        put_string(file->relative_filename.length ? file->relative_filename : file->filename);
        put_blob(file->content.data, file->content.size);
    }
    put_u32(scene->textures.count);
    for (size_t i = 0; i < scene->textures.count; i++) {
        const ufbx_texture *texture = scene->textures.data[i];
        put_u32(texture->has_file ? texture->file_index : UFBX_NO_INDEX);
        put_string(texture->name);
        put_string(texture->uv_set);
        put_u32((texture->wrap_u == UFBX_WRAP_REPEAT ? 1 : 0) | (texture->wrap_v == UFBX_WRAP_REPEAT ? 2 : 0));
        const ufbx_matrix *m = &texture->uv_to_texture;
        const float uv[] = { m->m00, -m->m01, m->m01 + m->m03, -m->m10, m->m11, 1 - m->m11 - m->m13 };
        put(uv, sizeof(uv));
    }
}

static const ufbx_texture *file_texture(ufbx_material_map map)
{
    if (!map.texture || !map.texture_enabled) return NULL;
    if (map.texture->type == UFBX_TEXTURE_FILE && map.texture->has_file) return map.texture;
    unsupported_textures++;
    return NULL;
}

static void write_materials(void)
{
    put_u32(scene->materials.count);
    for (size_t i = 0; i < scene->materials.count; i++) {
        const ufbx_material *m = scene->materials.data[i];
        const ufbx_material_pbr_maps *p = &m->pbr;
        const ufbx_material_fbx_maps *f = &m->fbx;
        const ufbx_texture *slots[] = {
            file_texture(p->base_color), file_texture(p->normal_map), file_texture(p->roughness),
            file_texture(p->metalness), file_texture(p->emission_color), file_texture(p->opacity),
            file_texture(p->ambient_occlusion), file_texture(f->bump),
        };
        for (size_t j = 0; j < m->textures.count; j++) {
            bool supported = false;
            for (size_t k = 0; k < sizeof(slots) / sizeof(*slots); k++) supported |= slots[k] == m->textures.data[j].texture;
            if (!supported && m->textures.data[j].texture->type == UFBX_TEXTURE_FILE) unsupported_textures++;
        }
        complex_materials += p->transmission_factor.value_real > 0 || p->coat_factor.value_real > 0 ||
            p->subsurface_factor.value_real > 0 || p->sheen_factor.value_real > 0;

        put_string(m->name);
        ufbx_vec3 base = p->base_color.has_value ? p->base_color.value_vec3 : (ufbx_vec3){ 1, 1, 1 };
        double factor = p->base_factor.has_value ? p->base_factor.value_real : 1.0;
        put_vec3((ufbx_vec3){ base.x * factor, base.y * factor, base.z * factor });
        put_vec3(p->emission_color.value_vec3);
        put_f32(p->emission_factor.has_value ? p->emission_factor.value_real : 1);
        put_f32(slots[2] && !p->roughness.has_value ? 1 : p->roughness.value_real);
        put_f32(slots[3] && !p->metalness.has_value ? 1 : p->metalness.value_real);
        ufbx_vec3 transparent = f->transparency_color.value_vec3;
        float opacity = p->opacity.has_value ? p->opacity.value_real :
            1.0 - f->transparency_factor.value_real * (transparent.x + transparent.y + transparent.z) / 3;
        put_f32(opacity);
        put_f32(f->bump_factor.has_value ? f->bump_factor.value_real : 1);
        put_u32(m->features.double_sided.enabled ? 1 : 0);
        for (size_t j = 0; j < sizeof(slots) / sizeof(*slots); j++) put_u32(slots[j] ? slots[j]->typed_id : UFBX_NO_INDEX);
    }
}

static bool explicit_stack_range(const ufbx_anim_stack *stack)
{
    for (size_t i = 0; i < stack->props.props.count; i++) {
        const ufbx_prop *prop = &stack->props.props.data[i];
        if (strcmp(prop->name.data, "LocalStop") == 0 && prop->value_int != 0) return true;
        if (strcmp(prop->name.data, "LocalStart") == 0 && prop->value_int != 0) return true;
    }
    return false;
}

static bool is_transform_property(const char *prop)
{
    static const char *names[] = {
        "Lcl Translation", "Lcl Rotation", "Lcl Scaling", "PreRotation", "PostRotation",
        "RotationPivot", "ScalingPivot", "RotationOffset", "ScalingOffset",
        "RotationOrder", "RotationActive", "InheritType",
    };
    for (size_t i = 0; i < sizeof(names) / sizeof(*names); i++) if (strcmp(prop, names[i]) == 0) return true;
    return false;
}

static void write_vec3_keys(ufbx_baked_vec3_list keys, double begin, double end, bool constant)
{
    if (!keys.count) { put_u32(0); return; }
    size_t start = 0, stop = keys.count;
    while (start < stop && (float)(keys.data[start].time - begin) <= 0) start++;
    while (stop > start && (float)(keys.data[stop - 1].time - begin) >= (float)(end - begin)) stop--;
    put_u32(constant ? 1 : stop - start + 2);
    put_f32(0);
    if (!constant) {
        for (size_t i = start; i < stop; i++) put_f32(keys.data[i].time - begin);
        put_f32(end - begin);
    }
    put_vec3(ufbx_evaluate_baked_vec3(keys, begin));
    if (!constant) {
        for (size_t i = start; i < stop; i++) put_vec3(keys.data[i].value);
        put_vec3(ufbx_evaluate_baked_vec3(keys, end));
    }
}

static void put_quat(ufbx_quat q)
{
    const float values[] = { q.x, q.y, q.z, q.w };
    put(values, sizeof(values));
}

static void write_rotation_keys(ufbx_baked_quat_list keys, double begin, double end, bool constant)
{
    if (!keys.count) { put_u32(0); return; }
    size_t start = 0, stop = keys.count;
    while (start < stop && (float)(keys.data[start].time - begin) <= 0) start++;
    while (stop > start && (float)(keys.data[stop - 1].time - begin) >= (float)(end - begin)) stop--;
    put_u32(constant ? 1 : stop - start + 2);
    put_f32(0);
    if (!constant) {
        for (size_t i = start; i < stop; i++) put_f32(keys.data[i].time - begin);
        put_f32(end - begin);
    }
    put_quat(ufbx_evaluate_baked_quat(keys, begin));
    if (!constant) {
        for (size_t i = start; i < stop; i++) put_quat(keys.data[i].value);
        put_quat(ufbx_evaluate_baked_quat(keys, end));
    }
}

static void write_count_warning(size_t *count, size_t affected, const char *label)
{
    if (!affected) return;
    char suffix[3 * sizeof(affected) + 4];
    int suffix_length = snprintf(suffix, sizeof(suffix), " (%zu)", affected);
    size_t label_length = strlen(label);
    size_t length = label_length + (size_t)suffix_length;
    uint32_t zero = 0;
    put_u32(length);
    put(label, label_length);
    put(suffix, (size_t)suffix_length);
    put(&zero, (4 - (length % 4)) % 4);
    ++*count;
}

EMSCRIPTEN_KEEPALIVE bool md_load(const void *data, size_t size)
{
    ufbx_load_opts opts = { 0 };
    opts.file_format = UFBX_FILE_FORMAT_FBX;
    opts.target_axes = ufbx_axes_right_handed_y_up;
    opts.target_unit_meters = 1.0;
    opts.space_conversion = UFBX_SPACE_CONVERSION_MODIFY_GEOMETRY;
    opts.inherit_mode_handling = UFBX_INHERIT_MODE_HANDLING_COMPENSATE;
    opts.handedness_conversion_axis = UFBX_MIRROR_AXIS_X;
    opts.generate_missing_normals = true;
    opts.node_depth_limit = 256;
    opts.scale_helper_name = (ufbx_string){ "FBX Scale", 9 };
    ufbx_error error;
    scene = ufbx_load_memory(data, size, &opts, &error);
    return scene ? true : fail_ufbx(&error);
}

EMSCRIPTEN_KEEPALIVE bool md_geometry(void)
{
    put_u32(0x31584655); // UFX1
    write_nodes();
    put_u32(scene->meshes.count);
    for (size_t i = 0; i < scene->meshes.count && !message[0]; i++) write_mesh(scene->meshes.data[i]);
    if (message[0]) return false;
    write_textures();
    write_materials();
    return !message[0];
}

EMSCRIPTEN_KEEPALIVE bool md_animations(void)
{
    size_t clips_at = packet.size;
    put_u32(0);
    uint32_t clips = 0;
    for (size_t i = 0; i < scene->anim_stacks.count && !message[0]; i++) {
        const ufbx_anim_stack *stack = scene->anim_stacks.data[i];
        double key_begin = INFINITY, key_end = -INFINITY;
        bool other_animation = false;
        for (size_t l = 0; l < stack->layers.count; l++) {
            const ufbx_anim_layer *layer = stack->layers.data[l];
            for (size_t p = 0; p < layer->anim_props.count; p++) {
                ufbx_anim_prop prop = layer->anim_props.data[p];
                bool transform = prop.element->type == UFBX_ELEMENT_NODE && is_transform_property(prop.prop_name.data);
                for (size_t a = 0; a < 3; a++) {
                    const ufbx_anim_curve *curve = prop.anim_value->curves[a];
                    if (!curve || !curve->keyframes.count) continue;
                    if (!transform) {
                        if (prop.element->type != UFBX_ELEMENT_ANIM_LAYER) other_animation = true;
                        continue;
                    }
                    if (curve->min_time < key_begin) key_begin = curve->min_time;
                    if (curve->max_time > key_end) key_end = curve->max_time;
                }
            }
        }
        property_animation += other_animation;
        // Exporters can copy the same take range to every stack. Keep actual clip keys
        // unless the local range selects a narrower segment of the authored keys.
        bool explicit_range = explicit_stack_range(stack) && stack->time_end > stack->time_begin &&
            (stack->time_begin > key_begin || stack->time_end < key_end);
        double begin = explicit_range ? stack->time_begin : key_begin;
        double end = explicit_range ? stack->time_end : key_end;
        if (!(key_end > key_begin) || !(end > begin) || !isfinite((float)(end - begin))) {
            static_stacks++;
            continue;
        }

        ufbx_anim anim = *stack->anim;
        anim.time_begin = begin;
        anim.time_end = end;
        ufbx_bake_opts opts = { 0 };
        opts.resample_rate = 60.0;
        opts.minimum_sample_rate = 59.0;
        opts.key_reduction_enabled = true;
        opts.key_reduction_rotation = true;
        ufbx_error error;
        ufbx_baked_anim *baked = ufbx_bake_anim(scene, &anim, &opts, &error);
        if (!baked) return fail_ufbx(&error);
        if (baked->nodes.count) {
            put_string(stack->name);
            put_f32(end - begin);
            put_u32(baked->nodes.count);
            for (size_t j = 0; j < baked->nodes.count && !message[0]; j++) {
                const ufbx_baked_node *node = &baked->nodes.data[j];
                put_u32(node->typed_id);
                write_vec3_keys(node->translation_keys, begin, end, node->constant_translation);
                write_rotation_keys(node->rotation_keys, begin, end, node->constant_rotation);
                write_vec3_keys(node->scale_keys, begin, end, node->constant_scale);
            }
            clips++;
        } else static_stacks++;
        ufbx_free_baked_anim(baked);
    }
    replace_u32(clips_at, clips);

    size_t warnings_at = packet.size;
    put_u32(0);
    size_t warnings = 0;
    write_count_warning(&warnings, reduced_weights, "顶点已保留四个最高蒙皮权重并归一化");
    write_count_warning(&warnings, static_stacks, "无有效时长或变换的动作栈已省略");
    write_count_warning(&warnings, non_mesh_nodes, "存在附加属性、非三角几何、相机或灯光，仅显示网格");
    write_count_warning(&warnings, extra_color_sets, "网格仅导入首组顶点颜色");
    write_count_warning(&warnings, property_animation, "动作仅导入节点变换，存在其他动画属性");
    write_count_warning(&warnings, unsupported_textures, "高级贴图连接未导入");
    write_count_warning(&warnings, complex_materials, "高级材质以标准 PBR 材质显示");
    size_t warning_types[UFBX_WARNING_TYPE_COUNT] = { 0 };
    for (size_t i = 0; i < scene->metadata.warnings.count; i++) {
        ufbx_warning warning = scene->metadata.warnings.data[i];
        warning_types[warning.type] += warning.count;
    }
    for (size_t i = 0; i < scene->metadata.warnings.count; i++) {
        ufbx_warning warning = scene->metadata.warnings.data[i];
        write_count_warning(&warnings, warning_types[warning.type], warning.description.data);
        warning_types[warning.type] = 0;
    }
    replace_u32(warnings_at, warnings);
    ufbx_free_scene(scene);
    scene = NULL;
    return !message[0];
}

EMSCRIPTEN_KEEPALIVE const char *md_error(void) { return message; }
EMSCRIPTEN_KEEPALIVE const void *md_data(void) { return packet.data; }
EMSCRIPTEN_KEEPALIVE size_t md_size(void) { return packet.size; }

EMSCRIPTEN_KEEPALIVE void md_clear(void)
{
    ufbx_free_scene(scene);
    scene = NULL;
    free(packet.data);
    memset(&packet, 0, sizeof(packet));
    message[0] = '\0';
    reduced_weights = static_stacks = non_mesh_nodes = extra_color_sets = 0;
    property_animation = unsupported_textures = complex_materials = 0;
}
