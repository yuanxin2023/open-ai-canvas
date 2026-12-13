import { Popover } from "antd";
import { Info } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

export function TrafficHelp({ label, children, compact = false }: { label: string; children: ReactNode; compact?: boolean }) {
    const id = useId();
    const [open, setOpen] = useState(false);

    return (
        <Popover
            content={
                <div id={id} className="admin-traffic-help-content" data-compact={compact || undefined}>
                    {children}
                </div>
            }
            open={open}
            onOpenChange={setOpen}
            trigger={["hover", "focus", "click"]}
            placement="right"
        >
            <button
                type="button"
                className="admin-traffic-help"
                aria-label={`${label}说明`}
                aria-expanded={open}
                aria-describedby={open ? id : undefined}
                onKeyDown={(event) => {
                    if (event.key === "Escape" && open) {
                        event.stopPropagation();
                        setOpen(false);
                    }
                }}
            >
                <Info aria-hidden="true" />
            </button>
        </Popover>
    );
}
