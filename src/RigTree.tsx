import { useLayoutEffect, useRef, useState } from 'react';
import { Bone, ChevronDown, ChevronRight, Workflow } from 'lucide-react';
import type { Rig, RigBone } from './rig';

export function RigTree({ rig, selected, select }: {
  rig: Rig;
  selected: string;
  select: (id: string) => void;
}) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const current = useRef<HTMLButtonElement>(null);
  const toggle = (id: string) => setCollapsed((last) => {
    const next = new Set(last);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  useLayoutEffect(() => {
    if (!selected) return;
    const ancestors = new Set<string>();
    let bone = rig.bones.get(selected);
    if (bone) {
      while (bone.parent) {
        bone = bone.parent;
        ancestors.add(bone.id);
      }
      const root = rig.roots.find((group) => group.bones.includes(bone!));
      if (root) ancestors.add(root.id);
    }
    setCollapsed((last) => {
      if (![...ancestors].some((id) => last.has(id))) return last;
      return new Set([...last].filter((id) => !ancestors.has(id)));
    });
  }, [rig, selected]);
  useLayoutEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selected, collapsed]);

  function row(id: string, name: string, group: boolean, depth: number, children: readonly RigBone[]) {
    const open = !collapsed.has(id);
    const active = id === selected;
    const Icon = group ? Workflow : Bone;
    return (
      <li key={id}>
        <div className={`rig-tree-row${active ? ' selected' : ''}`} style={{ paddingInlineStart: 4 + Math.min(depth, 10) * 10 }}>
          {children.length > 0 ? (
            <button type="button" className="rig-disclosure" aria-expanded={open}
              aria-label={`${open ? '收起' : '展开'} ${name}`} onClick={() => toggle(id)}>
              {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
          ) : <span className="rig-disclosure" />}
          <button type="button" className="rig-node" title={name} data-rig-id={id}
            ref={active ? current : undefined} aria-pressed={active} onClick={() => select(id)}>
            <Icon size={13} /><span>{name}</span>
          </button>
        </div>
        {open && children.length > 0 && (
          <ul>{children.map((bone) => row(bone.id, bone.name, false, depth + 1, bone.children))}</ul>
        )}
      </li>
    );
  }
  return (
    <ul className="rig-tree" aria-label="骨架大纲">
      {rig.roots.map((group) => row(group.id, group.name, true, 0, group.bones))}
    </ul>
  );
}
