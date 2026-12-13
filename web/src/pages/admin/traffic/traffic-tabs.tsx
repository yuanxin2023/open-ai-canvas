import { useEffect, useRef, type KeyboardEvent } from "react";
import { useSearchParams } from "react-router";

const views = [
    ["overview", "总览"],
    ["depth", "访问深度"],
    ["heatmap", "时段热力图"],
    ["daily", "每日明细"],
    ["endpoints", "会话首末观察页"],
    ["paths", "相邻观察路径"],
    ["funnel", "创作意图漏斗"],
] as const;

export type TrafficView = (typeof views)[number][0];

export function useTrafficView() {
    const [params, setParams] = useSearchParams();
    const view = views.find(([key]) => key === params.get("view"))?.[0] ?? "overview";
    const changeView = (nextView: TrafficView) => {
        if (nextView === view) return;
        const nextParams = new URLSearchParams(params);
        if (nextView === "overview") nextParams.delete("view");
        else nextParams.set("view", nextView);
        setParams(nextParams, { preventScrollReset: true });
    };
    return { view, changeView };
}

export function TrafficTabs({ view, onChange }: { view: TrafficView; onChange: (view: TrafficView) => void }) {
    const list = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const tabList = list.current;
        const selected = tabList?.querySelector('[aria-selected="true"]');
        if (!tabList || !selected) return;
        const listBounds = tabList.getBoundingClientRect();
        const tabBounds = selected.getBoundingClientRect();
        if (tabBounds.left < listBounds.left) tabList.scrollLeft += tabBounds.left - listBounds.left;
        if (tabBounds.right > listBounds.right) tabList.scrollLeft += tabBounds.right - listBounds.right;
    }, [view]);

    const onKeyDown = (event: KeyboardEvent) => {
        const index = views.findIndex(([key]) => key === view);
        const last = views.length - 1;
        const nextIndex = event.key === "ArrowLeft" ? (index + last) % views.length : event.key === "ArrowRight" ? (index + 1) % views.length : event.key === "Home" ? 0 : event.key === "End" ? last : -1;
        if (nextIndex < 0) return;
        event.preventDefault();
        onChange(views[nextIndex]![0]);
        list.current?.querySelectorAll("button")[nextIndex]?.focus({ preventScroll: true });
    };

    return (
        <div ref={list} className="admin-traffic-tabs" role="tablist" aria-label="访问统计视图" onKeyDown={onKeyDown}>
            {views.map(([key, label]) => (
                <button key={key} type="button" id={`admin-traffic-tab-${key}`} role="tab" aria-selected={view === key} aria-controls={view === key ? "admin-traffic-view" : undefined} tabIndex={view === key ? 0 : -1} onClick={() => onChange(key)}>
                    {label}
                </button>
            ))}
        </div>
    );
}
