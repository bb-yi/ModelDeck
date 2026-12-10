import { useMemo, useReducer, useState } from "react";
import { RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import type { ModelInfo } from "./inspect";
import type { Stage } from "./stage";

export function MorphControls({
  info,
  stage,
  pause,
}: {
  info: ModelInfo;
  stage: Stage | null;
  pause: () => void;
}) {
  const [, refresh] = useReducer((value) => value + 1, 0);
  const [filter, setFilter] = useState("");
  const groups = info.morphGroups;

  const readValue = (group: ModelInfo["morphGroups"][number]) => {
    const first = group.targets[0];
    if (!first) return group.value;
    return stage?.morphValue(first.uuid, first.index) ?? first.value;
  };

  const activeCount = groups.filter((group) => Math.abs(readValue(group)) > 1e-4).length;

  const visibleGroups = useMemo(() => {
    const q = filter.trim().toLocaleLowerCase();
    if (!q) return groups;
    return groups.filter(
      (group) =>
        group.name.toLocaleLowerCase().includes(q) ||
        group.targets.some((target) => target.mesh.toLocaleLowerCase().includes(q)),
    );
  }, [groups, filter]);

  const resetAll = () => {
    pause();
    stage?.resetAllMorphs();
    refresh();
  };

  return (
    <section className="inspector-section morph-section">
      <div className="morph-header">
        <h3>
          <SlidersHorizontal size={14} />
          形态键{" "}
          <span className="section-count">
            {activeCount > 0 ? `${activeCount}/${groups.length}` : groups.length}
          </span>
        </h3>
        {groups.length > 0 && (
          <button
            type="button"
            className="morph-reset-all"
            disabled={activeCount === 0}
            title="将所有形态键权重归零"
            onClick={resetAll}
          >
            <RotateCcw size={12} />
            全部归零
          </button>
        )}
      </div>

      {!groups.length ? (
        <p className="quiet compact-quiet">
          当前模型未包含形态键（OBJ/STL 等格式通常不携带形态键，可使用 FBX / GLB / glTF 查看）。
        </p>
      ) : (
        <>
          {groups.length > 6 && (
            <label className="morph-search">
              <Search size={13} />
              <input
                type="text"
                aria-label="搜索形态键"
                placeholder="筛选形态键…"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              />
              {filter && (
                <button
                  type="button"
                  aria-label="清空形态键搜索"
                  onClick={() => setFilter("")}
                >
                  <X size={11} />
                </button>
              )}
            </label>
          )}
          <div className="morph-list" role="list" aria-label="形态键列表">
            {visibleGroups.map((group) => {
              const value = readValue(group);
              const min = Math.min(0, value);
              const max = Math.max(1, value);
              const isActive = Math.abs(value) > 1e-4;
              const meshSummary =
                group.targets.length > 1
                  ? `${group.targets.length} 个网格：${group.targets.map((t) => t.mesh).join("、")}`
                  : group.targets[0]?.mesh ?? "";

              return (
                <div
                  className={"morph-item " + (isActive ? "active" : "")}
                  key={group.name}
                  role="listitem"
                >
                  <div className="morph-item-head">
                    <span className="morph-name" title={group.name}>
                      {group.name}
                    </span>
                    {group.targets.length > 1 && (
                      <small className="morph-badge" title={meshSummary}>
                        {group.targets.length} 网格
                      </small>
                    )}
                    <output className="morph-value">
                      {Math.round(value * 100)}% ({value.toFixed(2)})
                    </output>
                    <button
                      type="button"
                      className={"morph-zero " + (isActive ? "lit" : "")}
                      aria-label={`归零 ${group.name}`}
                      title="归零此形态键"
                      disabled={!isActive}
                      onClick={() => {
                        pause();
                        stage?.morphTargets(group.targets, 0);
                        refresh();
                      }}
                    >
                      <RotateCcw size={11} />
                    </button>
                  </div>
                  <input
                    type="range"
                    aria-label={`形态键 ${group.name}`}
                    min={min}
                    max={max}
                    step="0.01"
                    value={value}
                    onChange={(event) => {
                      pause();
                      stage?.morphTargets(group.targets, +event.target.value);
                      refresh();
                    }}
                  />
                  {group.targets.length === 1 && group.targets[0]?.mesh && (
                    <small className="morph-mesh" title={meshSummary}>
                      {group.targets[0].mesh}
                    </small>
                  )}
                </div>
              );
            })}
            {!visibleGroups.length && (
              <p className="quiet compact-quiet">没有匹配的形态键</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
