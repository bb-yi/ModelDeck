import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import * as ToggleGroup from '@radix-ui/react-toggle-group';
import * as Tooltip from '@radix-ui/react-tooltip';
import type { ReactElement } from 'react';

// Locally styled shadcn/ui primitives. Source licenses ship with the desktop build.
export const ResizablePanel = Panel;
export const ResizablePanelGroup = PanelGroup;
export function ResizableHandle() {
  return <PanelResizeHandle className="divider" aria-label="调整文件栏宽度" />;
}
export const Toggle = ToggleGroup;
export const Tips = Tooltip.Provider;
export function Tip({
  label,
  children,
}: {
  label: string;
  children: ReactElement;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tip" sideOffset={7}>
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
