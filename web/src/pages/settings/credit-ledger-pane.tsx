import { Alert, Button, Select, Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { PaginationBar, TableSurface } from "@/components/layout/workspace-page";
import { WalletHistoryRow } from "@/components/layout/workspace-wallet-history-row";
import { getWallet, type WalletHistoryEntry } from "@/services/api/wallet";

type LedgerFilter = "all" | "income" | "consume" | "refund";

const ledgerFilterOptions: Array<{ label: string; value: LedgerFilter }> = [
    { label: "全部", value: "all" },
    { label: "充值与调整", value: "income" },
    { label: "模型消费", value: "consume" },
    { label: "退款", value: "refund" },
];

export function CreditLedgerPane() {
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
            { title: "发生时间", dataIndex: "createdAt", width: 180, render: (value: string) => dayjs(value).format("YYYY/MM/DD HH:mm:ss") },
            { title: "变动明细", render: (_, entry) => <WalletHistoryRow entry={entry} /> },
        ],
        [],
    );

    return (
        <div className="min-w-0">
            <div className="settings-pane-header">
                <div className="min-w-0">
                    <h2>积分流水</h2>
                    <p>查看积分收入、模型消费、退款与账户调整记录。</p>
                </div>
            </div>

            <div className="app-workspace-surface flex min-h-14 flex-wrap items-center justify-between gap-3 rounded-lg p-3">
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
                <Button aria-label="刷新积分流水" title="刷新积分流水" icon={<RefreshCw className="size-4" />} loading={loading} onClick={() => void loadLedger()} />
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

            <TableSurface className="mt-4 rounded-lg border-border/70 bg-transparent">
                <Table
                    className="app-data-table"
                    rowKey="id"
                    columns={columns}
                    dataSource={entries}
                    loading={loading}
                    pagination={false}
                    tableLayout="fixed"
                    scroll={{ x: 1000 }}
                    locale={{ emptyText: filter === "all" ? "暂无积分流水" : "当前筛选下没有积分流水" }}
                />
            </TableSurface>
            <PaginationBar alwaysShow current={page} pageSize={pageSize} total={total} pageSizeOptions={[20, 50, 100]} onChange={(nextPage, nextPageSize) => void loadLedger(nextPageSize !== pageSize ? 1 : nextPage, nextPageSize)} />
        </div>
    );
}
