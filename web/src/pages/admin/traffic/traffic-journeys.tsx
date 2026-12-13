import type { ColumnsType } from "antd/es/table";
import { ArrowRight } from "lucide-react";
import { useState } from "react";

import { siteTrafficPageLabels } from "@/lib/site-traffic";
import type { SiteTrafficOperations, SiteTrafficPage } from "@/services/api/site-traffic";
import { AdminDataTable, AdminEmpty } from "../components/admin-ui";
import { TrafficHelp } from "./traffic-help";
import "./traffic-operations.css";

export type TrafficJourneysProps = {
    data?: SiteTrafficOperations;
    loading: boolean;
    unavailableValue: string;
    partial: boolean;
};

type EndpointPage = SiteTrafficOperations["endpoints"]["first"]["pages"][number];
type PathRow = SiteTrafficOperations["paths"]["rows"][number] & { key: string; rank: number };
type FunnelStep = SiteTrafficOperations["funnel"]["steps"][number];

const count = new Intl.NumberFormat("zh-CN");
const ratio = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = (value: number | null) => (value === null ? "无可用分母" : `${ratio.format(value * 100)}%`);
const pageLabel = (page: SiteTrafficPage) => (Object.hasOwn(siteTrafficPageLabels, page) ? siteTrafficPageLabels[page] : "未登记页面");
const funnelKeys = ["inspirations", "open_create", "create", "submit"] as const;
const funnelLabels: Record<FunnelStep["key"], string> = {
    inspirations: "浏览灵感",
    open_create: "灵感点击进入创作",
    create: "创作 PV",
    submit: "提交任意模式意图",
};

function TrafficShare({ rate }: { rate: number | null }) {
    return (
        <div className="admin-traffic-share">
            <span>{percent(rate)}</span>
            {rate !== null ? (
                <span className="admin-traffic-share-track" aria-hidden="true">
                    <i style={{ width: `${rate * 100}%` }} />
                </span>
            ) : null}
        </div>
    );
}

const endpointColumns: ColumnsType<EndpointPage> = [
    { title: "页面", dataIndex: "page", width: 188, render: (page: SiteTrafficPage) => <span className="admin-traffic-ops-name">{pageLabel(page)}</span> },
    { title: "会话", dataIndex: "visits", align: "center", width: 88, render: (value: number) => count.format(value) },
    { title: "占 PV 会话", dataIndex: "rate", align: "center", width: 112, render: (rate: number | null) => <TrafficShare rate={rate} /> },
];
const pathColumns: ColumnsType<PathRow> = [
    {
        title: "相邻观察路径",
        key: "path",
        width: 300,
        render: (_, row) => (
            <div className="admin-traffic-ops-path">
                <span className="admin-traffic-ops-rank">{row.rank}</span>
                <div className="admin-traffic-ops-route">
                    <span className="admin-traffic-ops-name">{pageLabel(row.from)}</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                    <span className="sr-only">到</span>
                    <span className="admin-traffic-ops-name">{pageLabel(row.to)}</span>
                </div>
            </div>
        ),
    },
    { title: "涉及会话", dataIndex: "visits", align: "center", width: 96, render: (value: number) => count.format(value) },
    { title: "占 PV 会话", dataIndex: "rate", align: "center", width: 112, render: (rate: number | null) => <TrafficShare rate={rate} /> },
];

export function TrafficEndpoints({ data, loading, unavailableValue }: TrafficJourneysProps) {
    const [endpoint, setEndpoint] = useState<"first" | "last">("first");
    const selectedEndpoint = data?.endpoints[endpoint];
    const endpointLabel = endpoint === "first" ? "首个观察页" : "末个观察页";

    return (
        <section className="admin-traffic-ops-panel" aria-labelledby="admin-traffic-endpoints-title" aria-busy={loading}>
            <header className="admin-traffic-ops-heading">
                <div>
                    <h2 id="admin-traffic-endpoints-title">会话首末观察页</h2>
                    <TrafficHelp label="会话首末观察页">
                        <p>取所选范围内每个有 PV 的会话最早或最晚接收秒的页面。同秒有多个页面时计入歧义，保留在分母并单独显示。它反映所选时段内的观察结果，无法据此推算真实退出、跳出或停留。</p>
                        <p>用首个观察页检查活动承接，用末个观察页检查下一步按钮与相关内容，再结合相邻观察路径判断。</p>
                    </TrafficHelp>
                </div>
                <div className="admin-traffic-ops-toggle" role="group" aria-label="切换首末观察页">
                    <button type="button" aria-pressed={endpoint === "first"} onClick={() => setEndpoint("first")}>
                        首个观察页
                    </button>
                    <button type="button" aria-pressed={endpoint === "last"} onClick={() => setEndpoint("last")}>
                        末个观察页
                    </button>
                </div>
            </header>
            {data && selectedEndpoint ? (
                <p className="admin-traffic-ops-note">
                    PV 会话 <strong>{count.format(data.endpoints.visits)}</strong> · 歧义未分配 <strong>{count.format(selectedEndpoint.undeterminedVisits)}</strong>
                </p>
            ) : null}
            <AdminDataTable<EndpointPage>
                skeletonColumns={3}
                table={{ rowKey: "page", size: "small", loading, columns: endpointColumns, dataSource: selectedEndpoint?.pages ?? [], pagination: false, tableLayout: "fixed", scroll: { x: 420 } }}
                empty={<AdminEmpty title={data ? `当前范围暂无可确定的${endpointLabel}` : unavailableValue} description={data ? "同秒多页面歧义单独保留，不强行分配到页面。" : undefined} />}
            />
        </section>
    );
}

export function TrafficPaths({ data, loading, unavailableValue }: TrafficJourneysProps) {
    const paths: PathRow[] = (data?.paths.rows ?? []).slice(0, 10).map((row, index) => ({ ...row, key: `${row.from}:${row.to}`, rank: index + 1 }));
    return (
        <section className="admin-traffic-ops-panel" aria-labelledby="admin-traffic-paths-title" aria-busy={loading}>
            <header className="admin-traffic-ops-heading">
                <div>
                    <h2 id="admin-traffic-paths-title">Top 10 相邻观察路径</h2>
                    <TrafficHelp label="相邻观察路径">
                        <p>按服务端接收秒观察相邻 PV 页面对。单个会话同一路径只计一次，但可出现在多条路径中。歧义点不跨越串接。跨标签、范围截断及接收延迟均会影响结果，路径占比不能相加。</p>
                        <p>高频路径可优先放置便捷入口；预期衔接较弱时核对按钮命名、位置和内容关联，再观察调整前后的变化。</p>
                    </TrafficHelp>
                </div>
            </header>
            {data ? (
                <p className="admin-traffic-ops-note">
                    PV 会话 <strong>{count.format(data.paths.visits)}</strong> · 含歧义会话 <strong>{count.format(data.paths.ambiguousVisits)}</strong>
                </p>
            ) : null}
            <AdminDataTable<PathRow>
                skeletonColumns={3}
                table={{ rowKey: "key", size: "small", loading, columns: pathColumns, dataSource: paths, pagination: false, tableLayout: "fixed", scroll: { x: 535 } }}
                empty={<AdminEmpty title={data ? "当前范围暂无可确认的相邻观察路径" : unavailableValue} description={data ? "单页会话或存在同秒歧义时，不补造页面衔接。" : undefined} />}
            />
        </section>
    );
}

export function TrafficFunnel({ data, loading, unavailableValue, partial }: TrafficJourneysProps) {
    const steps = data ? funnelKeys.flatMap((key) => data.funnel.steps.filter((step) => step.key === key)) : [];
    const noStart = steps[0]?.visits === 0;
    const columns: ColumnsType<FunnelStep> = [
        {
            title: "固定步骤",
            dataIndex: "key",
            width: 212,
            render: (key: FunnelStep["key"]) => (
                <div className="admin-traffic-ops-path">
                    <span className="admin-traffic-funnel-marker" aria-hidden="true" />
                    <span className="admin-traffic-ops-name">{funnelLabels[key]}</span>
                </div>
            ),
        },
        {
            title: "严格确认",
            key: "confirmed",
            align: "center",
            width: 136,
            render: (_, row) =>
                noStart ? (
                    row.key === "inspirations" ? (
                        "0"
                    ) : (
                        "—"
                    )
                ) : (
                    <span className="admin-traffic-ops-cell-stack">
                        <strong>{count.format(row.visits)}</strong>
                        <small>允许同秒 {count.format(row.possibleVisits)}</small>
                    </span>
                ),
        },
        { title: "同秒顺序待定", dataIndex: "uncertainVisits", align: "center", width: 128, render: (value: number) => (noStart ? "—" : count.format(value)) },
        { title: "起点到达率", dataIndex: "rate", align: "center", width: 120, render: (rate: number | null) => (noStart ? "—" : percent(rate)) },
        { title: "相对上步比例", key: "previousRate", align: "center", width: 128, render: (_, row) => (noStart ? "—" : row.key === "inspirations" ? "起点" : percent(row.previousRate)) },
    ];

    return (
        <section className="admin-traffic-ops-panel" aria-labelledby="admin-traffic-funnel-title" aria-busy={loading}>
            <header className="admin-traffic-ops-heading">
                <div>
                    <h2 id="admin-traffic-funnel-title">创作意图漏斗</h2>
                    <TrafficHelp label="创作意图漏斗">
                        <p>同一会话的固定四步按服务端接收秒严格递增时才确认。允许同秒表示可能到达，两种比例均按严格确认会话计算。提交仅为意图，任务创建、生成和计费分别统计。</p>
                        <p>先核对灵感内容、进入创作入口及提交引导。直接进入创作或使用内嵌灵感的会话不会补记前置步骤。</p>
                    </TrafficHelp>
                </div>
                {data && partial ? (
                    <span className="admin-traffic-ops-badge" data-tone="warning">
                        时段进行中
                    </span>
                ) : null}
            </header>
            {noStart ? (
                <p className="admin-traffic-ops-empty" role="status">
                    当前范围暂无漏斗起点会话
                </p>
            ) : null}
            <AdminDataTable<FunnelStep>
                skeletonColumns={5}
                table={{ rowKey: "key", size: "small", loading, columns, dataSource: steps, pagination: false, tableLayout: "fixed", scroll: { x: 724 } }}
                empty={<AdminEmpty title={data ? "当前范围暂无漏斗数据" : unavailableValue} />}
            />
        </section>
    );
}
