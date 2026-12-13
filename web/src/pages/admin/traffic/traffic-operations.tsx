import type { ColumnsType } from "antd/es/table";
import type { ReactNode } from "react";

import type { SiteTrafficOperations } from "@/services/api/site-traffic";
import { AdminDataTable, AdminEmpty } from "../components/admin-ui";
import { TrafficHelp } from "./traffic-help";
import { trafficEventTime } from "./traffic-range";
import "./traffic-operations.css";

type TrafficOperationsProps = { data?: SiteTrafficOperations; loading: boolean; unavailableValue: string; partial: boolean };

type AnomalyMetric = SiteTrafficOperations["anomalies"]["metrics"][number];

const count = new Intl.NumberFormat("zh-CN");
const ratio = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = (value: number | null) => (value === null ? "无可用分母" : `${ratio.format(value * 100)}%`);
const metricLabels: Record<AnomalyMetric["key"], string> = {
    visitors: "UV 访客",
    pageViews: "PV 浏览量",
    visits: "访问会话",
    actions: "关键操作（含导航）",
};
const statusLabels: Record<AnomalyMetric["status"], string> = {
    increase: "上升触发提示",
    decrease: "下降触发提示",
    stable: "未触发当前规则",
    insufficient_sample: "样本不足，暂不可判断",
    zero_baseline: "上期为 0，暂不可判断",
    unavailable: "历史不可比，暂不可判断",
};

export function trafficAnomalySummary(anomalies: SiteTrafficOperations["anomalies"]) {
    if (anomalies.status === "outside_retention") return { label: "上期超出保留窗口，暂不可比", warning: true };
    if (anomalies.status !== "ready") return { label: "历史不足，暂不可比", warning: true };
    const triggered = anomalies.metrics.filter((metric) => metric.status === "increase" || metric.status === "decrease").length;
    if (triggered > 0) return { label: `${triggered} 项指标触发波动提示`, warning: true };
    const undetermined = anomalies.metrics.filter((metric) => metric.status !== "stable").length;
    if (undetermined > 0) return { label: `${undetermined} 项指标暂不可判断`, warning: true };
    return { label: "未触发波动规则", warning: false };
}

export function TrafficVisitorMix({ data, loading, unavailableValue, partial, children }: TrafficOperationsProps & { children: ReactNode }) {
    const mix = data?.visitorMix;
    return (
        <section className="admin-traffic-ops-panel admin-traffic-visitor-panel" aria-labelledby="admin-traffic-visitor-mix-title" aria-busy={loading}>
            <header className="admin-traffic-ops-heading">
                <div>
                    <h2 id="admin-traffic-visitor-mix-title">访客结构</h2>
                    <TrafficHelp label="访客结构">
                        <p>根据有 PV 的匿名浏览器标识划分。范围开始前的保留历史已有 PV 时记为回访，其余记为首次观测。浏览器缓存清理、多设备和历史覆盖会影响结果。</p>
                        {mix?.status === "ready" ? (
                            <p>
                                前置回看区间（上海时间） {trafficEventTime(mix.lookbackFrom)} 至 {trafficEventTime(mix.lookbackTo)}，不含结束时刻。
                            </p>
                        ) : null}
                        <p>首次观测减少时先检查活动入口和落地页，回访减少时先检查内容更新与召回节奏。比较两类访客时同时看数量和占比。</p>
                    </TrafficHelp>
                </div>
                {data && partial ? (
                    <span className="admin-traffic-ops-badge" data-tone="warning">
                        时段进行中
                    </span>
                ) : null}
            </header>
            {!mix ? (
                <p className="admin-traffic-ops-note" role="status">
                    {loading ? "正在读取访客结构…" : unavailableValue}
                </p>
            ) : mix.status === "no_lookback" ? (
                <p className="admin-traffic-ops-notice" role="status">
                    范围内 PV 访客 {count.format(mix.visitors)}。无前置回看窗口，无法划分首次观测与回访。
                </p>
            ) : mix.visitors === 0 ? (
                <AdminEmpty title="当前范围暂无 PV 访客" />
            ) : (
                <div className="admin-traffic-visitor-mix">
                    {mix.firstObservedRate !== null && mix.returningRate !== null ? (
                        <div
                            className="admin-traffic-visitor-ring"
                            aria-label={`范围内 PV 访客 ${count.format(mix.visitors)}`}
                            style={{ background: `conic-gradient(var(--admin-status-info) 0 ${mix.firstObservedRate * 100}%, var(--admin-chart-secondary) 0 100%)` }}
                        >
                            <div>
                                <strong>{count.format(mix.visitors)}</strong>
                                <span>访客</span>
                            </div>
                        </div>
                    ) : (
                        <span>范围内 PV 访客 {count.format(mix.visitors)}</span>
                    )}
                    <dl className="admin-traffic-visitor-legend">
                        <div>
                            <dt>首次观测</dt>
                            <dd>
                                <strong>{mix.firstObservedVisitors === null ? "不可用" : count.format(mix.firstObservedVisitors)}</strong>
                                <span>{percent(mix.firstObservedRate)}</span>
                            </dd>
                        </div>
                        <div>
                            <dt>回访</dt>
                            <dd>
                                <strong>{mix.returningVisitors === null ? "不可用" : count.format(mix.returningVisitors)}</strong>
                                <span>{percent(mix.returningRate)}</span>
                            </dd>
                        </div>
                    </dl>
                </div>
            )}
            {children}
        </section>
    );
}

export function TrafficAnomalies({ data, loading, unavailableValue, partial }: TrafficOperationsProps) {
    const anomalies = data?.anomalies;
    const comparable = anomalies?.status === "ready";
    const historyNote = anomalies?.status === "outside_retention" ? "上期超出保留窗口，暂不可判断" : "历史不足，暂不可判断";
    const columns: ColumnsType<AnomalyMetric> = [
        { title: "指标", dataIndex: "key", width: 160, render: (key: AnomalyMetric["key"]) => metricLabels[key] },
        { title: "本期", dataIndex: "current", align: "center", width: 88, render: (value: number) => count.format(value) },
        {
            title: "上期基线",
            dataIndex: "previous",
            align: "center",
            width: 96,
            render: (value: number | null) => (comparable && value !== null ? count.format(value) : "不可比"),
        },
        {
            title: "等时段变化",
            key: "change",
            align: "center",
            width: 116,
            render: (_, row) => {
                if (!comparable || row.previous === null) return "不可比";
                const delta = row.current - row.previous;
                return (
                    <span className="admin-traffic-ops-cell-stack">
                        <strong>
                            {delta > 0 ? "+" : ""}
                            {count.format(delta)}
                        </strong>
                        <small>{row.previous === 0 ? "基数为 0" : row.relativeChange === null ? "比例不可算" : `${row.relativeChange > 0 ? "+" : ""}${percent(row.relativeChange)}`}</small>
                    </span>
                );
            },
        },
        {
            title: (
                <span className="admin-traffic-title-row">
                    规则判断 <TrafficHelp label="规则判断">只有满足全部阈值才提示波动；样本不足或历史不可比时暂不可判断。</TrafficHelp>
                </span>
            ),
            key: "status",
            align: "center",
            width: 192,
            render: (_, row) => (
                <span className="admin-traffic-ops-badge" data-tone={comparable && (row.status === "increase" || row.status === "decrease") ? "warning" : undefined}>
                    {comparable ? statusLabels[row.status] : historyNote}
                </span>
            ),
        },
    ];

    return (
        <section className="admin-traffic-ops-panel" aria-label="异常波动明细" aria-busy={loading}>
            <header className="admin-traffic-ops-heading">
                <div>
                    <h2 id="admin-traffic-anomalies-title">等时段比较</h2>
                    <TrafficHelp label="异常波动">
                        <p>固定比较 UV、PV、访问会话与关键操作。关键操作包含导航和提交意图。上期值至少 30、绝对变化至少 10 且相对变化至少 30% 时触发提示。</p>
                        <p>访客与 PV 同降时先核对活动与入口；访客平稳但操作减少时再核对功能入口及意图采集。先确认时间范围和基线，再排查原因。</p>
                    </TrafficHelp>
                </div>
                {data && partial ? (
                    <span className="admin-traffic-ops-badge" data-tone="warning">
                        时段进行中
                    </span>
                ) : null}
            </header>
            {anomalies && !comparable ? (
                <p className="admin-traffic-ops-notice" role="status">
                    {historyNote}；不标为正常。
                </p>
            ) : null}
            {data && partial ? <p className="admin-traffic-ops-note">按已过去的时长与上期比较，数值仍会变化。</p> : null}
            <AdminDataTable<AnomalyMetric>
                skeletonColumns={5}
                table={{ rowKey: "key", size: "small", loading, columns, dataSource: anomalies?.metrics ?? [], pagination: false, tableLayout: "fixed", scroll: { x: 652 } }}
                empty={<AdminEmpty title={data ? "暂无可比较指标" : unavailableValue} />}
            />
        </section>
    );
}
