import { Fragment, useId, useRef, useState, type KeyboardEvent } from "react";

import type { SiteTrafficHeatmapCell } from "@/services/api/site-traffic";
import { AdminEmpty } from "../components/admin-ui";
import { TrafficHelp } from "./traffic-help";

const weekdays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const count = new Intl.NumberFormat("zh-CN");
const historyLabels = { retained: "保留范围内，不保证完整采集", partial: "历史不足，仅含部分保留时段", unknown: "历史覆盖未知", outside_range: "所选范围没有此时段" };

function describeCell(cell: SiteTrafficHeatmapCell) {
    return `${weekdays[cell.weekday - 1]} ${String(cell.hour).padStart(2, "0")}:00–${String(cell.hour + 1).padStart(2, "0")}:00 · ${cell.pageViews === null ? "PV 不可用，不视作 0" : `累计 ${count.format(cell.pageViews)} PV，非小时平均值`} · 时段出现 ${cell.hours} 次，完整小时 ${cell.completedHours} 次${cell.partial ? "，含进行中小时" : ""} · ${historyLabels[cell.historyStatus]}`;
}

export function TrafficHeatmap({ cells, emptyTitle, updating }: { cells?: SiteTrafficHeatmapCell[]; emptyTitle: string; updating: boolean }) {
    const tooltipId = useId();
    const section = useRef<HTMLElement>(null);
    const grid = useRef<HTMLDivElement>(null);
    const [focusedCell, setFocusedCell] = useState(0);
    const [activeCell, setActiveCell] = useState<{ cell: SiteTrafficHeatmapCell; left: number; top: number } | null>(null);
    const showCell = (cell: SiteTrafficHeatmapCell, target: HTMLButtonElement) => {
        const bounds = section.current?.getBoundingClientRect();
        if (!bounds) return;
        const cellBounds = target.getBoundingClientRect();
        const scrollBounds = grid.current?.parentElement?.getBoundingClientRect();
        if (scrollBounds && (cellBounds.right < scrollBounds.left || cellBounds.left > scrollBounds.right)) {
            setActiveCell(null);
            return;
        }
        setActiveCell({ cell, left: cellBounds.left + cellBounds.width / 2 - bounds.left, top: cellBounds.top - bounds.top });
    };
    const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
        if (event.key === "Escape") {
            setActiveCell(null);
            return;
        }
        const row = Math.floor(index / 24);
        const hour = index % 24;
        const offset =
            event.key === "ArrowLeft" && hour > 0
                ? -1
                : event.key === "ArrowRight" && hour < 23
                  ? 1
                  : event.key === "ArrowUp" && row > 0
                    ? -24
                    : event.key === "ArrowDown" && row < 6
                      ? 24
                      : event.key === "Home"
                        ? -hour
                        : event.key === "End"
                          ? 23 - hour
                          : null;
        if (offset === null) return;
        event.preventDefault();
        grid.current?.querySelector<HTMLButtonElement>(`[data-index="${index + offset}"]`)?.focus();
    };
    const max = (cells ?? []).reduce((value, cell) => Math.max(value, cell.pageViews ?? 0), 0);
    return (
        <section ref={section} className="admin-traffic-heatmap" aria-labelledby="admin-traffic-heatmap-title">
            <div className="admin-traffic-heading">
                <div className="admin-traffic-heading-main">
                    <div>
                        <div className="admin-traffic-title-row">
                            <h2 id="admin-traffic-heatmap-title">访问时段热力图</h2>
                            <TrafficHelp label="访问时段热力图">按上海时间合计相同星期及小时的 PV。悬停或聚焦格子可查看累计 PV、时段次数及历史覆盖。用方向键移动，虚线表示该格含进行中的小时。</TrafficHelp>
                            {updating ? (
                                <span className="admin-traffic-section-pill" role="status">
                                    更新中…
                                </span>
                            ) : null}
                        </div>
                        <p>上海时间 · 累计 PV</p>
                    </div>
                </div>
                <div className="admin-traffic-heatmap-legend" aria-label="热力图图例">
                    <span>低</span>
                    {[0, 1, 2, 3, 4].map((level) => (
                        <i key={level} data-level={level} aria-hidden="true" />
                    ))}
                    <span>高</span>
                    <span>？历史未知</span>
                    <span>— 无窗口</span>
                </div>
            </div>
            {cells ? (
                <>
                    <div
                        className="admin-traffic-heatmap-scroll"
                        role="region"
                        aria-label="访问时段网格，可横向滚动"
                        tabIndex={0}
                        onScroll={() => {
                            const focused = document.activeElement;
                            const cell = cells.find((item) => (item.weekday - 1) * 24 + item.hour === focusedCell);
                            if (cell && focused instanceof HTMLButtonElement && grid.current?.contains(focused)) showCell(cell, focused);
                            else setActiveCell(null);
                        }}
                    >
                        <div ref={grid} className="admin-traffic-heatmap-grid" onMouseLeave={() => setActiveCell(null)}>
                            <span aria-hidden="true" />
                            {Array.from({ length: 24 }, (_, hour) => (
                                <span className="admin-traffic-heatmap-axis" key={hour}>
                                    {hour % 3 === 0 ? `${String(hour).padStart(2, "0")}:00` : ""}
                                </span>
                            ))}
                            {weekdays.map((day, index) => (
                                <Fragment key={day}>
                                    <span className="admin-traffic-heatmap-axis">{day}</span>
                                    {cells
                                        .filter((cell) => cell.weekday === index + 1)
                                        .sort((left, right) => left.hour - right.hour)
                                        .map((cell) => {
                                            const cellIndex = (cell.weekday - 1) * 24 + cell.hour;
                                            const level = cell.pageViews === null || cell.pageViews === 0 ? 0 : Math.max(1, Math.ceil((cell.pageViews / max) * 4));
                                            return (
                                                <button
                                                    key={cellIndex}
                                                    type="button"
                                                    className="admin-traffic-heatmap-cell"
                                                    data-level={level}
                                                    data-history={cell.historyStatus}
                                                    data-unknown={cell.pageViews === null}
                                                    data-partial={cell.partial}
                                                    aria-label={describeCell(cell)}
                                                    aria-describedby={tooltipId}
                                                    data-index={cellIndex}
                                                    tabIndex={focusedCell === cellIndex ? 0 : -1}
                                                    onMouseEnter={(event) => showCell(cell, event.currentTarget)}
                                                    onFocus={(event) => {
                                                        setFocusedCell(cellIndex);
                                                        showCell(cell, event.currentTarget);
                                                    }}
                                                    onBlur={() => setActiveCell(null)}
                                                    onClick={(event) => showCell(cell, event.currentTarget)}
                                                    onKeyDown={(event) => moveFocus(event, cellIndex)}
                                                >
                                                    {cell.historyStatus === "outside_range" ? "—" : cell.pageViews === null ? "？" : cell.pageViews === 0 ? "0" : ""}
                                                </button>
                                            );
                                        })}
                                </Fragment>
                            ))}
                        </div>
                    </div>
                    <div id={tooltipId} role="tooltip" className="admin-traffic-heatmap-tip" hidden={!activeCell} style={activeCell ? { left: `clamp(0px, ${activeCell.left}px - 9rem, 100% - 18rem)`, top: activeCell.top } : undefined}>
                        {activeCell ? describeCell(activeCell.cell) : null}
                    </div>
                </>
            ) : (
                <AdminEmpty title={emptyTitle} description="仅在当前范围读取成功后展示，不用空网格冒充零访问。" />
            )}
        </section>
    );
}
