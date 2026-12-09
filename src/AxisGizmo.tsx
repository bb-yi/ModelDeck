import { useLayoutEffect, useRef } from 'react';
import { Quaternion, Vector3 } from 'three';
import { axes, type Stage, type CameraView } from './stage';

export function AxisGizmo({
  stage,
  choose,
}: {
  stage: Stage;
  choose: (view: CameraView) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const buttons =
      root.current!.querySelectorAll<HTMLButtonElement>('.axis-tip');
    const lines = root.current!.querySelectorAll('line');
    const inverse = new Quaternion(),
      vector = new Vector3();
    const project = (camera: Quaternion) => {
      inverse.copy(camera).invert();
      axes.forEach(({ direction }, i) => {
        vector.fromArray(direction).applyQuaternion(inverse);
        const x = 38 + vector.x * 25,
          y = 38 - vector.y * 25;
        Object.assign(buttons[i].style, {
          left: `${x}px`,
          top: `${y}px`,
          zIndex: String(3 + Math.round(vector.z * 2)),
        });
        buttons[i].dataset.aligned = String(vector.z > 0.9999);
        lines[i].setAttribute('x2', String(x));
        lines[i].setAttribute('y2', String(y));
      });
    };
    project(stage.orientation);
    stage.onOrientation = project;
    return () => {
      stage.onOrientation = undefined;
    };
  }, [stage]);
  return (
    <div ref={root} className="orientation" role="group" aria-label="轴向导航">
      <svg width="76" height="76" aria-hidden="true">
        {axes.map((a) => (
          <line
            key={a.view}
            className={'axis-' + a.label.slice(-1)}
            x1="38"
            y1="38"
          />
        ))}
      </svg>
      {axes.map((a) => (
        <button
          key={a.view}
          aria-label={a.name}
          title={a.name + ' (' + a.label + ')'}
          className={
            'axis-tip axis-' +
            a.label.slice(-1) +
            (a.label.startsWith('−') ? ' negative' : '')
          }
          onClick={(e) => {
            const opposite = axes.find((other) =>
              other.direction.every((v, i) => v === -a.direction[i]),
            );
            choose(
              e.currentTarget.dataset.aligned === 'true' && opposite
                ? opposite.view
                : a.view,
            );
          }}
        >
          {a.label.startsWith('−') ? '' : a.label}
        </button>
      ))}
    </div>
  );
}
