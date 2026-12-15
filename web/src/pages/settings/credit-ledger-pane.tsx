import { Alert, Button, Grid, Select, Spin, Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { Info, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { PaginationBar, TableSurface } from "@/components/layout/workspace-page";
import { WalletHistoryAmount, WalletHistoryBalance, WalletHistoryRow } from "@/components/layout/workspace-wallet-history-row";
import { AntTooltip } from "@/components/ui/base/tooltip/ant-tooltip";
import { EmptyState } from "@/components/ui/product/empty-state";
import { getWallet, type WalletHistoryEntry } from "@/services/api/wallet";

type LedgerFilter = "all" | "income" | "consume" | "refund";

const ledgerFilterOptions: Array<{ label: string; value: LedgerFilter }> = [
    { label: "全部", value: "all" },
    { label: "充值与调整", value: "income" },
    { label: "模型消费", value: "consume" },
    { label: "退款", value: "refund" },
];

export function CreditLedgerPane() {
    const screens = Grid.useBreakpoint();
    const [entries, setEntries] = useState<WalletHistoryEntry[]>([]);
    const [filter, setFilter] = useState<LedgerFilter>("all");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const requestSequence = useRef(0);

    const loadLedger = useCallback(
        async (targetPage = page, targetPageSize = pageSize, targetFilter = filter) => {
            const sequence = ++requestSequence.current;
            setLoading(true);
            setError("");
            try {
                const result = await getWallet(targetPage, targetPageSize, targetFilter);
                if (sequence !== requestSequence.current) return;
                setEntries(result.entries);
                setTotal(result.total);
                setPage(result.page);
                setPageSize(result.pageSize);
            } catch (loadError) {
                if (sequence === requestSequence.current) {
                    setError(loadError instanceof Error ? loadError.message : "读取积分流水失败");
                }
            } finally {
                if (sequence === requestSequence.current) setLoading(false);
            }
        },
        [filter, page, pageSize],
    );

    useEffect(() => {
        void loadLedger();
    }, []);

    const columns = useMemo<ColumnsType<WalletHistoryEntry>>(
        () => [
            { title: "发生时间", dataIndex: "createdAt", width: 166, render: (value: string) => <LedgerTime value={value} /> },
            { title: "变动明细", key: "detail", render: (_, entry) => <WalletHistoryRow entry={entry} /> },
            { title: "积分变动", key: "amount", width: 140, align: "right", render: (_, entry) => <WalletHistoryAmount entry={entry} /> },
            {
                title: (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        结算后余额
                        <LedgerBalanceHint />
                    </span>
                ),
                key: "balance",
                width: 140,
                align: "right",
                render: (_, entry) => <WalletHistoryBalance entry={entry} />,
            },
        ],
        [],
    );

    return (
        <div className="settings-credit-ledger min-w-0">
            <div className="settings-pane-header">
                <div className="min-w-0">
                    <h2>积分流水</h2>
                    <p className="flex items-center gap-1">
                        <span>结算后余额包含当时其他未结算任务的预留积分。</span>
                        {screens.xl === false ? <LedgerBalanceHint /> : null}
                    </p>
                </div>
            </div>

            <div className="settings-ledger-toolbar">
                <div className="settings-ledger-filters">
                    <Select<LedgerFilter>
                        aria-label="流水类型"
                        value={filter}
                        options={ledgerFilterOptions}
                        className="w-36"
                        onChange={(value) => {
                            setFilter(value);
                            setPage(1);
                            void loadLedger(1, pageSize, value);
                        }}
                    />
                    <span className="settings-ledger-count" role="status">
                        {loading ? "正在加载…" : error ? "记录数暂不可用" : `共 ${total} 条记录`}
                    </span>
                </div>
                <Button aria-label="刷新积分流水" icon={<RefreshCw className="size-4" />} loading={loading} onClick={() => void loadLedger()}>
                    刷新
                </Button>
            </div>

            {error ? (
                <Alert
                    className="mt-4"
                    type="error"
                    showIcon
                    message="积分流水加载失败"
                    description={error}
                    action={
                        <Button size="small" onClick={() => void loadLedger()}>
                            重试
                        </Button>
                    }
                />
            ) : null}

            {screens.xl === false ? (
                <Spin spinning={loading}>
                    <div className="settings-ledger-mobile" aria-label="积分流水" aria-busy={loading}>
                        {entries.length ? (
                            entries.map((entry) => (
                                <article key={entry.id} className="settings-ledger-mobile-row">
                                    <WalletHistoryRow entry={entry} />
                                    <LedgerTime value={entry.createdAt} />
                                    <dl className="settings-ledger-mobile-values">
                                        <div>
                                            <dt>积分变动</dt>
                                            <dd>
                                                <WalletHistoryAmount entry={entry} />
                                            </dd>
                                        </div>
                                        <div>
                                            <dt>结算后余额</dt>
                                            <dd>
                                                <WalletHistoryBalance entry={entry} />
                                            </dd>
                                        </div>
                                    </dl>
                                </article>
                            ))
                        ) : (
                            <EmptyState title={filter === "all" ? "暂无积分流水" : "当前筛选下没有积分流水"} />
                        )}
                    </div>
                </Spin>
            ) : (
                <TableSurface className="settings-ledger-table rounded-lg border-border/70 bg-transparent">
                    <Table
                        className="app-data-table"
                        rowKey="id"
                        columns={columns}
                        dataSource={entries}
                        loading={loading}
                        pagination={false}
                        tableLayout="fixed"
                        scroll={{ x: 640 }}
                        locale={{ emptyText: <EmptyState title={filter === "all" ? "暂无积分流水" : "当前筛选下没有积分流水"} /> }}
                    />
                </TableSurface>
            )}
            <PaginationBar alwaysShow current={page} pageSize={pageSize} total={total} pageSizeOptions={[20, 50, 100]} onChange={(nextPage, nextPageSize) => void loadLedger(nextPageSize !== pageSize ? 1 : nextPage, nextPageSize)} />
        </div>
    );
}

function LedgerBalanceHint() {
    return (
        <AntTooltip placement="topRight" title="可用余额不包含冻结积分。结算后余额包含当时尚未结算的预留积分。" trigger={["hover", "focus", "click"]}>
            <button type="button" aria-label="结算后余额说明" className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
                <Info className="size-4" aria-hidden="true" />
            </button>
        </AntTooltip>
    );
}

function LedgerTime({ value }: { value: string }) {
    return (
        <time className="settings-ledger-time" dateTime={value}>
            <span>{dayjs(value).format("YYYY/MM/DD")}</span>
            <span>{dayjs(value).format("HH:mm:ss")}</span>
        </time>
    );
}
