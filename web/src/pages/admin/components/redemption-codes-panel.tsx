import { useEffect, useMemo, useRef, useState } from "react";
import { App, Button, Form, Input, InputNumber, Modal, Popconfirm, Segmented, Select, Space, Switch } from "antd";
import type { ColumnsType } from "antd/es/table";
import { Ban, Copy, Eye, KeyRound, RefreshCw, Search, TicketCheck } from "lucide-react";

import { PaginationBar } from "@/pages/admin/components/admin-ui";
import { AdminModal } from "@/pages/admin/ui/overlays";
import { formatCredits } from "@/constant/credits";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { ApiError } from "@/services/api/request";
import { listAdministrators, type AdminUser } from "@/services/api/auth";
import {
    createAdminRedeemBatch,
    redeemCapabilityLabel,
    type RedeemAllowedCapability,
    disableAdminRedeemBatch,
    disableAdminRedeemCode,
    listAdminRedeemBatchCodes,
    listAdminRedeemBatches,
    searchAdminRedeemBatches,
    searchAdminRedeemCodes,
    type AdminRedeemCode,
    type AdminRedeemCodeSearchResult,
    type RedeemBatch,
    type RedeemBatchLifecycle,
    type RedeemFundingSummary,
    type RedeemFundingSource,
} from "@/services/api/wallet";
import { AdminDataTable, AdminExportButton, AdminRowActions, AdminStatusBadge, AdminTableEmpty, type AdminStatusTone } from "./admin-ui";
import { AdminFieldTag, AdminRecordCell, AdminRecordTime } from "../ui/record";

export type RedeemFormValues = { amount?: number | null; count?: number | null; note?: string; onePerUser?: boolean; allowedCapability?: RedeemAllowedCapability; expiresAt?: string };
export type PendingRedeemBatch = {
    amountMicrocredits: number;
    count: number;
    totalMicrocredits: number;
    note?: string;
    onePerUser: boolean;
    allowedCapability: RedeemAllowedCapability;
    expiresAt?: string;
};
type BatchValidity = "all" | "active" | "expired";
export type DetailStatus = "all" | "available" | "redeemed" | "expired" | "disabled";

export const MICRO_CREDITS_PER_CREDIT = 1_000_000;
export const DEFAULT_CREATE_VALUES: RedeemFormValues = { amount: 10, count: 10, onePerUser: false, allowedCapability: "" };
export const GENERATED_PREVIEW_LIMIT = 200;
export const DETAIL_STATUS_LABELS: Record<DetailStatus, string> = {
    all: "全部状态",
    available: "可用",
    redeemed: "已核销",
    expired: "已过期",
    disabled: "已禁用",
};

export default function RedemptionCodesPanel({
    fundingSource,
    isFullAdmin,
    createOpen,
    onCreateOpenChange,
    onCreateBlockedChange,
}: {
    fundingSource: RedeemFundingSource;
    isFullAdmin: boolean;
    createOpen: boolean;
    onCreateOpenChange: (open: boolean) => void;
    onCreateBlockedChange: (blocked: boolean) => void;
}) {
    const { message } = App.useApp();
    const [batches, setBatches] = useState<RedeemBatch[]>([]);
    const [generatedCodes, setGeneratedCodes] = useState<string[]>([]);
    const [generatedBatchId, setGeneratedBatchId] = useState("");
    const [selectedBatch, setSelectedBatch] = useState<RedeemBatch | null>(null);
    const [lookupResult, setLookupResult] = useState<AdminRedeemCodeSearchResult | null>(null);
    const [lookupOpen, setLookupOpen] = useState(false);
    const [lookupNotFound, setLookupNotFound] = useState(false);
    const [pendingCreate, setPendingCreate] = useState<PendingRedeemBatch | null>(null);
    const [loading, setLoading] = useState(true);
    const [listError, setListError] = useState("");
    const [uncertainCreateNotice, setUncertainCreateNotice] = useState("");
    const [creating, setCreating] = useState(false);
    const [disablingBatchIds, setDisablingBatchIds] = useState<Set<string>>(() => new Set());
    const [keyword, setKeyword] = useState("");
    const debouncedKeyword = useDebouncedValue(keyword);
    const [validity, setValidity] = useState<BatchValidity>("all");
    const [lifecycle, setLifecycle] = useState<Exclude<RedeemBatchLifecycle, "all">>("ongoing");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [total, setTotal] = useState(0);
    const [creatorId, setCreatorId] = useState("");
    const [administratorOptions, setAdministratorOptions] = useState<AdminUser[]>([]);
    const [fundingSummary, setFundingSummary] = useState<RedeemFundingSummary | null>(null);
    const [form] = Form.useForm<RedeemFormValues>();
    const listRequestRef = useRef(0);
    const lookupRequestRef = useRef(0);
    const createInFlightRef = useRef(false);
    const batchMutationsRef = useRef(new Set<string>());
    const watchedAmount = Form.useWatch("amount", form);
    const watchedCount = Form.useWatch("count", form);

    const draftTotal = useMemo(() => {
        const amount = Number(watchedAmount);
        const count = Number(watchedCount);
        if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(count) || count <= 0) return null;
        const amountMicrocredits = Math.round(amount * MICRO_CREDITS_PER_CREDIT);
        const totalMicrocredits = amountMicrocredits * count;
        return Number.isSafeInteger(amountMicrocredits) && Number.isSafeInteger(totalMicrocredits) ? totalMicrocredits : null;
    }, [watchedAmount, watchedCount]);

    const creatorOptions = useMemo(() => {
        const options = new Map<string, string>();
        for (const item of administratorOptions) options.set(item.id, `@${item.username}`);
        for (const batch of batches) {
            if (batch.createdBy) options.set(batch.createdBy, batch.creatorUsername ? `@${batch.creatorUsername}` : batch.createdBy);
        }
        return Array.from(options, ([value, label]) => ({ value, label }));
    }, [administratorOptions, batches]);

    const reload = async (targetPage = page, targetPageSize = pageSize, queryOverride?: { keyword?: string; validity?: BatchValidity; lifecycle?: Exclude<RedeemBatchLifecycle, "all"> }) => {
        const requestId = ++listRequestRef.current;
        const rawQueryKeyword = (queryOverride?.keyword ?? debouncedKeyword).trim();
        // 非空搜索统一使用 POST，避免兑换码或片段进入批次列表 URL。
        const queryKeyword = rawQueryKeyword;
        const queryValidity = queryOverride?.validity ?? validity;
        const queryLifecycle = queryOverride?.lifecycle ?? lifecycle;
        setLoading(true);
        setListError("");
        setLookupNotFound(false);
        setBatches([]);
        setTotal(0);
        try {
            const params = {
                keyword: queryKeyword || undefined,
                validity: queryValidity === "all" ? undefined : queryValidity,
                lifecycle: queryLifecycle,
                fundingSource,
                creatorId: fundingSource === "module_admin" && isFullAdmin ? creatorId || undefined : undefined,
                page: targetPage,
                pageSize: targetPageSize,
            };
            const result = queryKeyword ? await searchAdminRedeemBatches(params) : await listAdminRedeemBatches(params);
            if (requestId !== listRequestRef.current) return false;
            const lastPage = Math.max(1, Math.ceil(result.total / targetPageSize));
            if (targetPage > lastPage) {
                setPage(lastPage);
                return true;
            }
            setBatches(result.batches);
            setTotal(result.total);
            setFundingSummary(result.fundingSummary ?? null);
            return true;
        } catch (error) {
            if (requestId === listRequestRef.current) {
                const detail = error instanceof Error ? error.message : "读取兑换码批次失败";
                setListError(detail);
                setFundingSummary(null);
                message.error(detail);
            }
            return false;
        } finally {
            if (requestId === listRequestRef.current) setLoading(false);
        }
    };

    const lookupCode = async (rawCode: string) => {
        const requestId = ++lookupRequestRef.current;
        try {
            const result = await searchAdminRedeemCodes(rawCode.trim().toLowerCase(), fundingSource, fundingSource === "module_admin" && isFullAdmin ? creatorId || undefined : undefined);
            if (requestId !== lookupRequestRef.current) return false;
            setLookupResult(result);
            setLookupOpen(result.matches.length > 0);
            setLookupNotFound(result.matches.length === 0);
            return true;
        } catch (error) {
            if (requestId === lookupRequestRef.current) {
                setLookupResult(null);
                setLookupOpen(false);
                const detail = error instanceof Error ? error.message : "查询兑换码失败";
                setListError(detail);
                const notFound = error instanceof ApiError && error.reason === "not_found";
                setLookupNotFound(notFound);
                if (notFound) message.warning(detail);
                else message.error(detail);
            }
            return false;
        }
    };

    useEffect(() => {
        if (createOpen) {
            form.setFieldsValue(DEFAULT_CREATE_VALUES);
        }
    }, [createOpen, form]);

    useEffect(() => {
        setKeyword("");
        setValidity("all");
        setLifecycle("ongoing");
        setCreatorId("");
        setPage(1);
        setSelectedBatch(null);
        if (isFullAdmin && fundingSource === "module_admin") {
            void listAdministrators({ page: 1, pageSize: 100 })
                .then((result) => setAdministratorOptions(result.users))
                .catch(() => setAdministratorOptions([]));
        }
    }, [fundingSource, isFullAdmin]);

    useEffect(() => {
        const search = debouncedKeyword.trim();
        if (isRedeemCodeSearchCandidate(search)) {
            void reload(page, pageSize);
            void lookupCode(search);
            return;
        }
        lookupRequestRef.current += 1;
        setLookupOpen(false);
        setLookupResult(null);
        setLookupNotFound(false);
        void reload(page, pageSize);
    }, [debouncedKeyword, validity, lifecycle, creatorId, fundingSource, page, pageSize]);

    const closeCreateDrawer = () => {
        if (creating || pendingCreate) return;
        form.resetFields();
        onCreateOpenChange(false);
    };

    const previewCreate = (values: RedeemFormValues) => {
        const amount = Number(values.amount);
        const count = Number(values.count);
        const amountMicrocredits = Math.round(amount * MICRO_CREDITS_PER_CREDIT);
        const totalMicrocredits = amountMicrocredits * count;
        if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(amountMicrocredits) || amountMicrocredits <= 0 || !Number.isInteger(count) || count < 1 || count > 5000 || !Number.isSafeInteger(totalMicrocredits)) {
            message.error("积分面额或生成数量超出可安全处理的范围");
            return;
        }
        if (!isFullAdmin && fundingSummary && totalMicrocredits > fundingSummary.availableMicrocredits) {
            message.error("可用积分不足，无法生成该批次");
            return;
        }
        let expiresAt: string | undefined;
        if (values.expiresAt) {
            const timestamp = new Date(values.expiresAt);
            if (Number.isNaN(timestamp.getTime()) || timestamp.getTime() <= Date.now()) {
                form.setFields([{ name: "expiresAt", errors: ["过期时间必须晚于当前时间"] }]);
                return;
            }
            expiresAt = timestamp.toISOString();
        }
        setPendingCreate({
            amountMicrocredits,
            count,
            totalMicrocredits,
            note: values.note?.trim() || undefined,
            onePerUser: Boolean(values.onePerUser),
            allowedCapability: values.allowedCapability || "",
            expiresAt,
        });
    };

    const createBatch = async () => {
        if (!pendingCreate || createInFlightRef.current) return;
        createInFlightRef.current = true;
        setCreating(true);
        try {
            const result = await createAdminRedeemBatch({
                amountMicrocredits: pendingCreate.amountMicrocredits,
                count: pendingCreate.count,
                note: pendingCreate.note,
                onePerUser: pendingCreate.onePerUser,
                allowedCapability: pendingCreate.allowedCapability,
                expiresAt: pendingCreate.expiresAt,
            });
            setPendingCreate(null);
            form.resetFields();
            onCreateOpenChange(false);
            setGeneratedCodes(result.codes);
            setGeneratedBatchId(result.batch.id);
            if (result.account) window.dispatchEvent(new CustomEvent("wallet:updated"));
            setLifecycle("ongoing");
            setPage(1);
            await reload(1, pageSize, { lifecycle: "ongoing" });
            message.success(`已生成 ${result.codes.length} 个兑换码`);
        } catch (error) {
            const detail = error instanceof Error ? error.message : "生成兑换码失败";
            if (isMutationResultUncertain(error)) {
                setPendingCreate(null);
                form.resetFields();
                onCreateOpenChange(false);
                onCreateBlockedChange(true);
                setPage(1);
                setKeyword("");
                setValidity("all");
                setLifecycle("ongoing");
                const refreshed = await reload(1, pageSize, { keyword: "", validity: "all", lifecycle: "ongoing" });
                setUncertainCreateNotice(`上一次生成请求的结果暂时无法确认：${detail}。${refreshed ? "已切换到未筛选的进行中列表，请核对最新批次。" : "进行中列表刷新失败，请在网络恢复后再次刷新。"} 核对完成前，生成入口已暂停。`);
                message.warning({ content: "生成结果待核对，系统没有自动重试。请检查进行中批次列表后再继续。", duration: 7 });
            } else {
                setPendingCreate(null);
                message.error(detail);
            }
        } finally {
            createInFlightRef.current = false;
            setCreating(false);
        }
    };

    const disableBatch = async (batch: RedeemBatch) => {
        if (batchMutationsRef.current.has(batch.id)) return;
        batchMutationsRef.current.add(batch.id);
        setDisablingBatchIds((current) => new Set(current).add(batch.id));
        try {
            const result = await disableAdminRedeemBatch(batch.id, batch.fundingSource);
            message.success(result.refundedMicrocredits > 0 ? `已禁用 ${result.disabledCount} 个兑换码，退回 ${formatCredits(result.refundedMicrocredits)} 积分` : `已禁用 ${result.disabledCount} 个兑换码`);
            if (result.refundedMicrocredits > 0) window.dispatchEvent(new CustomEvent("wallet:updated"));
        } catch (error) {
            const detail = error instanceof Error ? error.message : "禁用批次失败";
            if (isMutationResultUncertain(error)) message.warning({ content: `禁用结果暂时无法确认：${detail}。已刷新批次状态，请核对后再操作。`, duration: 6 });
            else message.error(detail);
        } finally {
            batchMutationsRef.current.delete(batch.id);
            setDisablingBatchIds((current) => {
                const next = new Set(current);
                next.delete(batch.id);
                return next;
            });
            await reload(page, pageSize);
        }
    };

    const columns: ColumnsType<RedeemBatch> = [
        { title: "创建时间", dataIndex: "createdAt", width: 120, render: (value: string) => <AdminRecordTime value={value} /> },
        {
            title: "批次",
            width: 210,
            render: (_, batch) => (
                <AdminRecordCell
                    primary={
                        <div className="flex flex-wrap items-center gap-1.5">
                            <button type="button" className="admin-table-primary-link" onClick={() => setSelectedBatch(batch)}>
                                {batch.note || "未备注批次"}
                            </button>
                            {batch.allowedCapability ? <AdminStatusBadge label={redeemCapabilityLabel(batch.allowedCapability)} tone={batch.allowedCapability === "image" ? "warning" : "info"} /> : null}
                            {batch.onePerUser ? <AdminStatusBadge label="限兑 1 次" tone="info" /> : null}
                        </div>
                    }
                    secondary={batch.id}
                />
            ),
        },
        ...(isFullAdmin && fundingSource === "module_admin" ? [{ title: "创建管理员", dataIndex: "creatorUsername", width: 140, render: (value: string | undefined, batch: RedeemBatch) => (value ? `@${value}` : batch.createdBy || "已注销") }] : []),
        { title: "单码积分", dataIndex: "amountMicrocredits", width: 120, align: "center", render: (value) => <span className="font-medium tabular-nums">{formatCredits(value)}</span> },
        { title: "总数", dataIndex: "count", width: 80, align: "center", render: (value) => <span className="tabular-nums">{value}</span> },
        { title: "状态分布", width: 300, align: "center", render: (_, batch) => <BatchStatusDistribution batch={batch} /> },
        { title: "过期时间", dataIndex: "expiresAt", width: 125, render: (value?: string) => (value ? <AdminRecordTime value={value} /> : <AdminFieldTag>永久有效</AdminFieldTag>) },
        {
            title: "操作",
            width: 220,
            align: "center",
            render: (_, batch) => (
                <div className="flex justify-center">
                    <AdminRowActions
                        primary={{ label: "查看明细", icon: <Eye className="size-3.5" />, onClick: () => setSelectedBatch(batch) }}
                        actions={[
                            {
                                key: "disable",
                                label: "禁用批次",
                                icon: <Ban className="size-3.5" />,
                                danger: true,
                                disabled: (batch.availableCount ?? 0) <= 0 || disablingBatchIds.has(batch.id),
                                confirm: {
                                    title: "禁用该批次的可用兑换码？",
                                    description: `${batch.note || `批次 ${batch.id.slice(0, 8)}`}：${formatBatchDisableImpact(batch)}；已核销和已过期记录不变，操作不可撤销。`,
                                    okText: "确认禁用",
                                },
                                onClick: () => disableBatch(batch),
                            },
                        ]}
                    />
                </div>
            ),
        },
    ];
    const hasFilters = Boolean(keyword.trim() || validity !== "all" || creatorId);
    const codeQuery = isRedeemCodeSearchCandidate(keyword);

    return (
        <div className="admin-redemption-codes flex min-h-0 flex-1 flex-col">
            {!isFullAdmin ? <RedeemFundingOverview summary={fundingSummary} refreshing={loading} /> : null}
            {uncertainCreateNotice ? (
                <div className="admin-redemption-uncertain-notice" role="alert">
                    <div>
                        <strong>生成结果待核对</strong>
                        <p>{uncertainCreateNotice}</p>
                    </div>
                    <Button
                        loading={loading}
                        onClick={() => {
                            void (async () => {
                                setKeyword("");
                                setValidity("all");
                                setPage(1);
                                const refreshed = await reload(1, pageSize, { keyword: "", validity: "all" });
                                if (!refreshed) return;
                                setUncertainCreateNotice("");
                                onCreateBlockedChange(false);
                                message.success("进行中批次列表已刷新，请确认没有重复批次后再生成");
                            })();
                        }}
                    >
                        刷新进行中列表
                    </Button>
                </div>
            ) : null}
            <section className="flex min-h-0 flex-1" aria-label="兑换码批次列表">
                <AdminDataTable
                    toolbar={
                        <Input
                            allowClear
                            aria-label="搜索兑换码或批次"
                            className="app-list-search"
                            prefix={<Search className="size-4 text-foreground/40" />}
                            value={keyword}
                            placeholder="搜索兑换码片段、批次备注、积分或数量"
                            onChange={(event) => {
                                setKeyword(event.target.value);
                                setPage(1);
                            }}
                        />
                    }
                    toolbarActive={hasFilters}
                    toolbarFilters={
                        <>
                            <Segmented
                                aria-label="按兑换码批次生命周期筛选"
                                value={lifecycle}
                                options={[
                                    { label: "进行中", value: "ongoing" },
                                    { label: "已结束", value: "completed" },
                                ]}
                                onChange={(value) => {
                                    setLifecycle(value as Exclude<RedeemBatchLifecycle, "all">);
                                    setPage(1);
                                }}
                            />
                            <Select<BatchValidity>
                                aria-label="按批次到期状态筛选"
                                className="w-44"
                                disabled={codeQuery}
                                value={validity}
                                onChange={(value) => {
                                    setValidity(value);
                                    setPage(1);
                                }}
                                options={[
                                    { label: "全部到期状态", value: "all" },
                                    { label: "批次未到期", value: "active" },
                                    { label: "批次已到期", value: "expired" },
                                ]}
                            />
                            {isFullAdmin && fundingSource === "module_admin" ? (
                                <Select
                                    allowClear
                                    aria-label="按创建管理员筛选"
                                    className="w-52"
                                    value={creatorId || undefined}
                                    placeholder="全部模块管理员"
                                    onChange={(value) => {
                                        setCreatorId(value || "");
                                        setPage(1);
                                    }}
                                    options={creatorOptions}
                                />
                            ) : null}
                        </>
                    }
                    onReset={() => {
                        setKeyword("");
                        setValidity("all");
                        setCreatorId("");
                        setPage(1);
                    }}
                    trailing={
                        <Button
                            type="text"
                            size="small"
                            icon={<RefreshCw className="size-3.5" />}
                            loading={loading}
                            onClick={() => {
                                void reload();
                            }}
                        >
                            刷新
                        </Button>
                    }
                    table={{ className: "app-data-table", rowKey: "id", size: "small", loading, pagination: false, columns, dataSource: batches, tableLayout: "fixed", scroll: { x: 1152 } }}
                    empty={
                        <AdminTableEmpty
                            filtered={hasFilters}
                            title={
                                listError
                                    ? codeQuery
                                        ? lookupNotFound
                                            ? "未找到兑换码"
                                            : "兑换码查询失败"
                                        : "批次读取失败"
                                    : codeQuery && lookupResult?.matches.length
                                      ? `已找到 ${lookupResult.total} 个兑换码`
                                      : codeQuery && lookupResult
                                        ? "未找到匹配的兑换码"
                                        : !hasFilters
                                          ? lifecycle === "ongoing"
                                              ? "暂无进行中的兑换码批次"
                                              : "暂无已结束的兑换码批次"
                                          : undefined
                            }
                            description={
                                listError ||
                                (codeQuery && lookupResult?.matches.length
                                    ? "可重新打开查询结果，查看状态和核销信息。"
                                    : codeQuery && lookupResult
                                      ? "批次列表仍按相同关键词筛选；已结束满 30 天的历史兑换码仅支持输入完整 32 位进行精确核验。"
                                      : !hasFilters
                                        ? lifecycle === "ongoing"
                                            ? "生成后的批次会在这里集中展示；全部核销、禁用或过期后会自动进入“已结束”。"
                                            : "全部核销、禁用或过期的批次会保留在这里供历史核对。"
                                        : undefined)
                            }
                            action={
                                !listError && codeQuery && lookupResult?.matches.length ? (
                                    <Button icon={<Eye className="size-4" />} onClick={() => setLookupOpen(true)}>
                                        查看查询结果
                                    </Button>
                                ) : !listError && lifecycle === "ongoing" && !hasFilters && !uncertainCreateNotice && (!isFullAdmin || fundingSource === "platform") ? (
                                    <Button type="primary" icon={<TicketCheck className="size-4" />} onClick={() => onCreateOpenChange(true)}>
                                        生成首个批次
                                    </Button>
                                ) : undefined
                            }
                        />
                    }
                    footer={
                        <PaginationBar
                            alwaysShow
                            current={page}
                            pageSize={pageSize}
                            total={total}
                            onChange={(nextPage, nextPageSize) => {
                                setPage(nextPageSize !== pageSize ? 1 : nextPage);
                                setPageSize(nextPageSize);
                            }}
                        />
                    }
                />
            </section>

            <CreateRedeemBatchModal
                open={createOpen}
                creating={creating}
                pending={pendingCreate}
                form={form}
                watchedAmount={watchedAmount}
                watchedCount={watchedCount}
                draftTotal={draftTotal}
                fundingSummary={fundingSummary}
                usesPersonalCredits={!isFullAdmin}
                onClose={closeCreateDrawer}
                onPreview={previewCreate}
                onPendingChange={setPendingCreate}
                onConfirm={() => void createBatch()}
            />

            <GeneratedCodesModal
                codes={generatedCodes}
                batchId={generatedBatchId}
                onClose={() => {
                    setGeneratedCodes([]);
                    setGeneratedBatchId("");
                }}
            />
            <RedeemCodeLookupModal
                open={lookupOpen}
                result={lookupResult}
                onClose={() => setLookupOpen(false)}
                onChanged={async () => {
                    await Promise.all([lookupCode(keyword), reload(page, pageSize)]);
                }}
            />
            <RedeemBatchCodesModal
                key={selectedBatch?.id || "closed"}
                batch={selectedBatch}
                onClose={() => setSelectedBatch(null)}
                onBatchChanged={async () => {
                    await reload(page, pageSize);
                }}
            />
        </div>
    );
}

function RedeemFundingOverview({ summary, refreshing }: { summary: RedeemFundingSummary | null; refreshing: boolean }) {
    const value = (amount?: number) => (typeof amount === "number" ? formatCredits(amount) : "--");
    return (
        <section className="admin-redemption-funding-overview" aria-label="个人兑换码资金概览" aria-busy={refreshing}>
            <div className="admin-redemption-funding-heading">
                <div>
                    <strong>个人资金概览</strong>
                    <p>冻结积分按兑换码占用和任务等其他预授权拆分。</p>
                </div>
                <span>{refreshing ? "正在刷新" : summary ? `账户总冻结 ${formatCredits(summary.totalReservedMicrocredits)}` : "暂时无法读取"}</span>
            </div>
            <dl className="admin-redemption-funding-grid">
                <div>
                    <dt>可分配积分</dt>
                    <dd>{value(summary?.availableMicrocredits)}</dd>
                    <small>可继续用于生成兑换码</small>
                </div>
                <div>
                    <dt>兑换码冻结</dt>
                    <dd>{value(summary?.redeemReservedMicrocredits)}</dd>
                    <small>未核销且尚未过期</small>
                </div>
                <div>
                    <dt>其他冻结</dt>
                    <dd>{value(summary?.otherReservedMicrocredits)}</dd>
                    <small>任务预扣等其他占用</small>
                </div>
            </dl>
        </section>
    );
}

function CreateRedeemBatchModal({
    open,
    creating,
    pending,
    form,
    watchedAmount,
    watchedCount,
    draftTotal,
    fundingSummary,
    usesPersonalCredits,
    onClose,
    onPreview,
    onPendingChange,
    onConfirm,
}: {
    open: boolean;
    creating: boolean;
    pending: PendingRedeemBatch | null;
    form: ReturnType<typeof Form.useForm<RedeemFormValues>>[0];
    watchedAmount?: number | null;
    watchedCount?: number | null;
    draftTotal: number | null;
    fundingSummary: RedeemFundingSummary | null;
    usesPersonalCredits: boolean;
    onClose: () => void;
    onPreview: (values: RedeemFormValues) => void;
    onPendingChange: (values: PendingRedeemBatch | null) => void;
    onConfirm: () => void;
}) {
    const insufficientCredits = usesPersonalCredits && fundingSummary !== null && draftTotal !== null && draftTotal > fundingSummary.availableMicrocredits;
    return (
        <>
            <AdminModal
                title="生成兑换码批次"
                open={open && !pending}
                centered
                width="min(680px, calc(100vw - 32px))"
                onCancel={onClose}
                rootClassName="admin-redemption-create-modal"
                destroyOnHidden
                mask={{ closable: !creating && !pending }}
                keyboard={!creating && !pending}
                closable={!creating && !pending}
                footer={
                    <div className="flex justify-end gap-2">
                        <Button disabled={creating || Boolean(pending)} onClick={onClose}>
                            取消
                        </Button>
                        <Button type="primary" loading={creating} disabled={Boolean(pending) || insufficientCredits} icon={<TicketCheck className="size-4" />} onClick={() => form.submit()}>
                            核对并继续
                        </Button>
                    </div>
                }
            >
                <div className="admin-redemption-create-intro">
                    <span className="admin-redemption-create-intro-icon" aria-hidden="true">
                        <KeyRound className="size-4" />
                    </span>
                    <div>
                        <strong>批量生成敏感凭证</strong>
                        <p>确认后会一次性写入完整批次。接口没有自动重试，遇到网络异常时请先回到列表核对。</p>
                    </div>
                </div>
                <Form form={form} layout="vertical" requiredMark={false} initialValues={DEFAULT_CREATE_VALUES} onFinish={onPreview}>
                    <Form.Item name="onePerUser" label="每人仅兑换一次" valuePropName="checked">
                        <Switch />
                    </Form.Item>
                    <Form.Item name="allowedCapability" label="积分用途">
                        <Select
                            options={[
                                { label: "通用积分", value: "" },
                                { label: "仅限图片", value: "image" },
                                { label: "仅限视频", value: "video" },
                            ]}
                        />
                    </Form.Item>
                    <section className="admin-redemption-create-section">
                        <div className="admin-redemption-create-section-heading">
                            <h3>批次参数</h3>
                            <p>积分最多保留 2 位小数；单批最多生成 5,000 个兑换码。</p>
                        </div>
                        <div className="admin-redemption-form-grid">
                            <Form.Item
                                name="amount"
                                label="每个兑换码的积分"
                                rules={[
                                    { required: true, message: "请填写积分面额" },
                                    {
                                        validator: (_, value) => {
                                            const numberValue = Number(value);
                                            const microcredits = Math.round(numberValue * MICRO_CREDITS_PER_CREDIT);
                                            return Number.isFinite(numberValue) && numberValue > 0 && Number.isSafeInteger(microcredits) && microcredits > 0 ? Promise.resolve() : Promise.reject(new Error("请输入可安全处理且大于 0 的积分"));
                                        },
                                    },
                                ]}
                            >
                                <InputNumber className="w-full" min={0.01} precision={2} placeholder="例如 10" />
                            </Form.Item>
                            <Form.Item
                                name="count"
                                label="生成数量"
                                rules={[
                                    { required: true, message: "请填写生成数量" },
                                    {
                                        validator: (_, value) => (Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 5000 ? Promise.resolve() : Promise.reject(new Error("请输入 1–5000 的整数"))),
                                    },
                                ]}
                            >
                                <InputNumber className="w-full" min={1} max={5000} precision={0} placeholder="例如 100" />
                            </Form.Item>
                        </div>
                        <Form.Item
                            name="expiresAt"
                            label="过期时间"
                            extra="留空表示永久有效；最终以服务器时间为准。"
                            rules={[
                                {
                                    validator: (_, value) => {
                                        if (!value) return Promise.resolve();
                                        const timestamp = new Date(value).getTime();
                                        return Number.isFinite(timestamp) && timestamp > Date.now() ? Promise.resolve() : Promise.reject(new Error("过期时间必须晚于当前时间"));
                                    },
                                },
                            ]}
                        >
                            <Input type="datetime-local" aria-label="批次过期时间" />
                        </Form.Item>
                        <Form.Item name="note" label="批次备注" extra="用于列表检索和后续追溯，不会展示给兑换用户。">
                            <Input.TextArea rows={3} maxLength={500} showCount placeholder="例如：2026 年秋季活动发放" />
                        </Form.Item>
                        <dl className="admin-redemption-live-summary" aria-label="待生成批次摘要">
                            {usesPersonalCredits ? (
                                <>
                                    <div>
                                        <dt>当前可用积分</dt>
                                        <dd>{fundingSummary ? formatCredits(fundingSummary.availableMicrocredits) : "--"}</dd>
                                    </div>
                                    <div>
                                        <dt>当前冻结积分</dt>
                                        <dd>{fundingSummary ? formatCredits(fundingSummary.totalReservedMicrocredits) : "--"}</dd>
                                    </div>
                                </>
                            ) : null}
                            <div>
                                <dt>单码积分</dt>
                                <dd>{Number(watchedAmount) > 0 ? formatCredits(Math.round(Number(watchedAmount) * MICRO_CREDITS_PER_CREDIT)) : "--"}</dd>
                            </div>
                            <div>
                                <dt>生成数量</dt>
                                <dd>{Number.isInteger(Number(watchedCount)) && Number(watchedCount) > 0 ? `${Number(watchedCount)} 个` : "--"}</dd>
                            </div>
                            <div className="is-emphasis">
                                <dt>{usesPersonalCredits ? "本批冻结积分" : "批次总面值"}</dt>
                                <dd className={insufficientCredits ? "text-status-error" : undefined}>{draftTotal !== null ? formatCredits(draftTotal) : "--"}</dd>
                            </div>
                            {usesPersonalCredits ? (
                                <div className="is-emphasis">
                                    <dt>生成后可用积分</dt>
                                    <dd>{fundingSummary && draftTotal !== null ? formatCredits(Math.max(0, fundingSummary.availableMicrocredits - draftTotal)) : "--"}</dd>
                                </div>
                            ) : null}
                        </dl>
                    </section>
                </Form>
            </AdminModal>

            <Modal
                title="确认生成兑换码批次"
                open={Boolean(pending)}
                centered
                okText="确认生成"
                cancelText="返回修改"
                onCancel={() => {
                    if (!creating) onPendingChange(null);
                }}
                onOk={onConfirm}
                confirmLoading={creating}
                mask={{ closable: !creating }}
                closable={!creating}
                keyboard={!creating}
                destroyOnHidden
                rootClassName="admin-modal-root"
            >
                {pending ? (
                    <div className="admin-operation-confirmation">
                        <p className="admin-operation-confirmation-copy">{usesPersonalCredits ? "确认后将立即冻结本批总面值；核销后最终消耗，未使用码禁用或过期时退回。" : "请核对本批次的总发放额度和有效期。确认后会立即生成，不能撤销整批记录。"}</p>
                        <dl className="admin-operation-confirmation-grid">
                            <div>
                                <dt>单码积分</dt>
                                <dd>{formatCredits(pending.amountMicrocredits)}</dd>
                            </div>
                            <div>
                                <dt>生成数量</dt>
                                <dd>{pending.count} 个</dd>
                            </div>
                            <div>
                                <dt>{usesPersonalCredits ? "冻结积分" : "批次总面值"}</dt>
                                <dd className="is-positive">{formatCredits(pending.totalMicrocredits)}</dd>
                            </div>
                            {usesPersonalCredits && fundingSummary ? (
                                <div>
                                    <dt>生成后可用积分</dt>
                                    <dd>{formatCredits(fundingSummary.availableMicrocredits - pending.totalMicrocredits)}</dd>
                                </div>
                            ) : null}
                            <div>
                                <dt>过期时间</dt>
                                <dd>{pending.expiresAt ? formatTime(pending.expiresAt) : "永久有效"}</dd>
                            </div>
                            <div className="is-wide">
                                <dt>批次备注</dt>
                                <dd>{pending.note || "未填写"}</dd>
                            </div>
                        </dl>
                    </div>
                ) : null}
            </Modal>
        </>
    );
}

function BatchStatusDistribution({ batch }: { batch: RedeemBatch }) {
    return (
        <div className="admin-redemption-status-distribution" aria-label={`可用 ${batch.availableCount ?? 0}，已核销 ${batch.redeemedCount ?? 0}，已过期 ${batch.expiredCount ?? 0}，已禁用 ${batch.disabledCount ?? 0}`}>
            <AdminStatusBadge label={`可用 ${batch.availableCount ?? 0}`} tone="success" />
            <AdminStatusBadge label={`核销 ${batch.redeemedCount ?? 0}`} tone="info" />
            <AdminStatusBadge label={`过期 ${batch.expiredCount ?? 0}`} tone="warning" />
            <AdminStatusBadge label={`禁用 ${batch.disabledCount ?? 0}`} tone="neutral" />
        </div>
    );
}

function GeneratedCodesModal({ codes, batchId, onClose }: { codes: string[]; batchId: string; onClose: () => void }) {
    const { message } = App.useApp();
    const content = codes.join("\n");
    const previewContent = codes.slice(0, GENERATED_PREVIEW_LIMIT).join("\n");
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(content);
            message.success("全部兑换码已复制");
        } catch {
            message.error("复制失败，请使用下载 TXT 保存兑换码");
        }
    };
    return (
        <Modal
            title={`已生成 ${codes.length} 个兑换码`}
            open={codes.length > 0}
            onCancel={onClose}
            destroyOnHidden
            rootClassName="admin-modal-root"
            footer={
                <Space>
                    <Button onClick={onClose}>完成</Button>
                    <Button icon={<Copy className="size-4" />} onClick={() => void copy()}>
                        复制全部
                    </Button>
                    <AdminExportButton
                        type="primary"
                        exportFile={() => new Blob([content + "\n"], { type: "text/plain;charset=utf-8" })}
                        fileName={() => `兑换码-${batchId.slice(0, 8) || "新批次"}-${new Date().toISOString().slice(0, 10)}.txt`}
                        label="下载 TXT"
                    />
                </Space>
            }
            width={760}
        >
            <div className="admin-redemption-sensitive-notice" role="status">
                兑换码已加密保存，可在批次明细中再次查看；它们仍属于敏感信息，不会写入浏览器存储，建议立即下载一份用于发放。
            </div>
            {codes.length > GENERATED_PREVIEW_LIMIT ? (
                <p className="admin-generated-codes-preview-note">
                    为保持页面流畅，这里仅预览前 {GENERATED_PREVIEW_LIMIT} 个；复制和下载仍包含全部 {codes.length} 个兑换码。
                </p>
            ) : null}
            <Input.TextArea aria-label="新生成的兑换码预览" value={previewContent} readOnly autoSize={{ minRows: 10, maxRows: 18 }} className="font-mono text-xs" />
        </Modal>
    );
}

function RedeemCodeLookupModal({ open, result, onClose, onChanged }: { open: boolean; result: AdminRedeemCodeSearchResult | null; onClose: () => void; onChanged: () => Promise<unknown> }) {
    const { message } = App.useApp();
    const [disabling, setDisabling] = useState(false);
    const [selectedCodeID, setSelectedCodeID] = useState("");
    const matches = result?.matches ?? [];
    const selected = matches.find((match) => match.code.id === selectedCodeID) || matches[0];
    const item = selected?.code;
    const batch = selected?.batch;

    useEffect(() => {
        if (matches.length > 0 && !matches.some((match) => match.code.id === selectedCodeID)) {
            setSelectedCodeID(matches[0].code.id);
        }
    }, [matches, selectedCodeID]);

    const copyCode = async () => {
        if (!item?.code) return;
        try {
            await navigator.clipboard.writeText(item.code);
            message.success("兑换码已复制");
        } catch {
            message.error("复制失败，请检查浏览器剪贴板权限");
        }
    };

    const disableCode = async () => {
        if (!item || !batch || disabling) return;
        setDisabling(true);
        try {
            const disabled = await disableAdminRedeemCode(batch.id, item.id, batch.fundingSource);
            message.success(disabled.refundedMicrocredits > 0 ? `兑换码已禁用，退回 ${formatCredits(disabled.refundedMicrocredits)} 积分` : "兑换码已禁用");
            if (disabled.refundedMicrocredits > 0) window.dispatchEvent(new CustomEvent("wallet:updated"));
        } catch (error) {
            const detail = error instanceof Error ? error.message : "禁用兑换码失败";
            if (isMutationResultUncertain(error)) message.warning({ content: `禁用结果暂时无法确认：${detail}。正在重新查询兑换码状态。`, duration: 6 });
            else message.error(detail);
        } finally {
            await onChanged();
            setDisabling(false);
        }
    };

    return (
        <Modal
            title={result && result.total > 1 ? `兑换码查询结果 · ${result.total} 条` : "兑换码查询结果"}
            open={open && matches.length > 0}
            onCancel={() => {
                if (!disabling) onClose();
            }}
            destroyOnHidden
            mask={{ closable: !disabling }}
            keyboard={!disabling}
            closable={!disabling}
            width={720}
            rootClassName="admin-modal-root"
            footer={
                <Space>
                    {item?.status === "unused" ? (
                        <Popconfirm
                            title={`禁用尾号 ${item.codeSuffix} 的兑换码？`}
                            description={`该兑换码面值 ${formatCredits(item.amountMicrocredits)} 积分，禁用后无法恢复。`}
                            okText="确认禁用"
                            cancelText="取消"
                            okButtonProps={{ danger: true }}
                            disabled={disabling}
                            onConfirm={() => disableCode()}
                        >
                            <Button danger loading={disabling} icon={<Ban className="size-4" />}>
                                禁用兑换码
                            </Button>
                        </Popconfirm>
                    ) : null}
                    <Button type="primary" disabled={disabling} onClick={onClose}>
                        关闭
                    </Button>
                </Space>
            }
        >
            {item && batch ? (
                <div className="space-y-4">
                    {matches.length > 1 ? (
                        <Select
                            className="w-full"
                            aria-label="选择匹配的兑换码"
                            value={item.id}
                            onChange={setSelectedCodeID}
                            options={matches.map((match) => ({ value: match.code.id, label: `${match.code.code} · ${formatCodeStatusLabel(match.code.status)}` }))}
                        />
                    ) : null}
                    {result?.truncated ? (
                        <div className="admin-redemption-sensitive-notice is-warning">
                            共匹配 {result.total} 个兑换码，当前仅展示前 {matches.length} 个。请继续输入更多字符缩小范围。
                        </div>
                    ) : null}
                    <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/25 px-3 py-2.5">
                        <KeyRound className="size-4 shrink-0 text-foreground/45" aria-hidden />
                        <code className="min-w-0 flex-1 break-all text-sm">{item.code}</code>
                        <Button type="text" size="small" aria-label="复制兑换码" icon={<Copy className="size-3.5" />} disabled={disabling} onClick={() => void copyCode()} />
                    </div>
                    <div className="admin-redemption-detail-summary">
                        {renderCodeStatus(item.status)}
                        <span>单码 {formatCredits(item.amountMicrocredits)} 积分</span>
                        <span>{item.expiresAt ? `到期 ${formatTime(item.expiresAt)}` : "永久有效"}</span>
                    </div>
                    <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/60 sm:grid-cols-2">
                        <LookupField
                            label="核销用户"
                            value={item.redeemedBy ? item.redeemedDisplayName || item.redeemedUsername || item.redeemedBy : "--"}
                            detail={item.redeemedBy ? (item.redeemedUsername ? `@${item.redeemedUsername}` : item.redeemedBy) : undefined}
                        />
                        <LookupField label="核销时间" value={formatTime(item.redeemedAt)} />
                        <LookupField label="核销 IP" value={item.redeemedIp || "--"} />
                        <LookupField label="所属批次" value={batch.note || "未备注批次"} detail={`批次 ${batch.id.slice(0, 8)}`} />
                        <LookupField label="批次创建时间" value={formatTime(batch.createdAt)} />
                        <LookupField label="批次状态分布" value={`可用 ${batch.availableCount} · 核销 ${batch.redeemedCount} · 过期 ${batch.expiredCount} · 禁用 ${batch.disabledCount}`} />
                    </dl>
                </div>
            ) : null}
        </Modal>
    );
}

function LookupField({ label, value, detail }: { label: string; value: string; detail?: string }) {
    return (
        <div className="min-w-0 bg-background px-4 py-3">
            <dt className="text-xs text-foreground/45">{label}</dt>
            <dd className="mt-1 break-words text-sm text-foreground/85">{value}</dd>
            {detail ? <dd className="mt-0.5 truncate text-xs text-foreground/40">{detail}</dd> : null}
        </div>
    );
}

function RedeemBatchCodesModal({ batch, onClose, onBatchChanged }: { batch: RedeemBatch | null; onClose: () => void; onBatchChanged: () => void | Promise<unknown> }) {
    const { message } = App.useApp();
    const [batchSummary, setBatchSummary] = useState<RedeemBatch | null>(batch);
    const [codes, setCodes] = useState<AdminRedeemCode[]>([]);
    const [loading, setLoading] = useState(false);
    const [detailError, setDetailError] = useState("");
    const [plaintextAvailable, setPlaintextAvailable] = useState(true);
    const [status, setStatus] = useState<DetailStatus>("all");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(50);
    const [total, setTotal] = useState(0);
    const [disablingCodeIds, setDisablingCodeIds] = useState<Set<string>>(() => new Set());
    const requestRef = useRef(0);
    const codeMutationsRef = useRef(new Set<string>());

    const loadDetails = async (targetPage = page, targetPageSize = pageSize, targetStatus = status) => {
        if (!batch) return false;
        const requestId = ++requestRef.current;
        setLoading(true);
        setDetailError("");
        setCodes([]);
        setTotal(0);
        try {
            const result = await listAdminRedeemBatchCodes(batch.id, batch.fundingSource, { status: targetStatus === "all" ? undefined : targetStatus, page: targetPage, pageSize: targetPageSize });
            if (requestId !== requestRef.current) return false;
            const lastPage = Math.max(1, Math.ceil(result.total / targetPageSize));
            if (targetPage > lastPage) {
                setPage(lastPage);
                return true;
            }
            setCodes(result.codes);
            setTotal(result.total);
            setPlaintextAvailable(result.plaintextAvailable);
            setBatchSummary(result.batch);
            return true;
        } catch (error) {
            if (requestId === requestRef.current) {
                const detail = error instanceof Error ? error.message : "读取兑换码明细失败";
                setDetailError(detail);
                message.error(detail);
            }
            return false;
        } finally {
            if (requestId === requestRef.current) setLoading(false);
        }
    };

    useEffect(() => {
        void loadDetails(page, pageSize, status);
    }, [batch, page, pageSize, status]);

    const copyCode = async (code?: string) => {
        if (!code) return;
        try {
            await navigator.clipboard.writeText(code);
            message.success("兑换码已复制");
        } catch {
            message.error("复制失败，请检查浏览器剪贴板权限");
        }
    };
    const copyPage = async () => {
        const content = codes
            .map((item) => item.code)
            .filter((code): code is string => Boolean(code))
            .join("\n");
        if (!content) return;
        try {
            await navigator.clipboard.writeText(content);
            message.success("本页兑换码已复制");
        } catch {
            message.error("复制失败，请检查浏览器剪贴板权限");
        }
    };
    const disableCode = async (item: AdminRedeemCode) => {
        if (!batch || codeMutationsRef.current.has(item.id)) return;
        codeMutationsRef.current.add(item.id);
        setDisablingCodeIds((current) => new Set(current).add(item.id));
        try {
            const disabled = await disableAdminRedeemCode(batch.id, item.id, batch.fundingSource);
            message.success(disabled.refundedMicrocredits > 0 ? `兑换码已禁用，退回 ${formatCredits(disabled.refundedMicrocredits)} 积分` : "兑换码已禁用");
            if (disabled.refundedMicrocredits > 0) window.dispatchEvent(new CustomEvent("wallet:updated"));
        } catch (error) {
            const detail = error instanceof Error ? error.message : "禁用兑换码失败";
            if (isMutationResultUncertain(error)) message.warning({ content: `禁用结果暂时无法确认：${detail}。已刷新明细，请核对后再操作。`, duration: 6 });
            else message.error(detail);
        } finally {
            await Promise.all([loadDetails(page, pageSize, status), Promise.resolve(onBatchChanged())]);
            codeMutationsRef.current.delete(item.id);
            setDisablingCodeIds((current) => {
                const next = new Set(current);
                next.delete(item.id);
                return next;
            });
        }
    };
    const detailsMutating = disablingCodeIds.size > 0;
    const columns: ColumnsType<AdminRedeemCode> = [
        {
            title: "兑换码",
            width: 330,
            render: (_, item) => (
                <div className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate text-xs">{item.code || `明文不可恢复 ····${item.codeSuffix}`}</code>
                    <Button type="text" size="small" aria-label="复制兑换码" icon={<Copy className="size-3.5" />} disabled={!item.code || loading || detailsMutating} onClick={() => void copyCode(item.code)} />
                </div>
            ),
        },
        { title: "状态", dataIndex: "status", width: 110, align: "center", render: renderCodeStatus },
        {
            title: "核销用户",
            width: 190,
            render: (_, item) =>
                item.redeemedBy ? (
                    <div>
                        <div className="text-sm">{item.redeemedDisplayName || item.redeemedUsername || item.redeemedBy}</div>
                        <div className="truncate text-xs text-foreground/40">{item.redeemedUsername ? `@${item.redeemedUsername}` : item.redeemedBy}</div>
                    </div>
                ) : (
                    <span className="text-foreground/35">--</span>
                ),
        },
        { title: "核销时间", dataIndex: "redeemedAt", width: 180, align: "center", render: formatTime },
        { title: "核销 IP", dataIndex: "redeemedIp", width: 150, align: "center", render: (value) => value || <span className="text-foreground/35">--</span> },
        {
            title: "操作",
            width: 90,
            align: "center",
            render: (_, item) =>
                item.status === "unused" ? (
                    <Popconfirm
                        title={`禁用尾号 ${item.codeSuffix} 的兑换码？`}
                        description={`该兑换码面值 ${formatCredits(item.amountMicrocredits)} 积分，禁用后无法恢复。`}
                        okText="确认禁用"
                        cancelText="取消"
                        okButtonProps={{ danger: true }}
                        onConfirm={() => disableCode(item)}
                    >
                        <Button type="text" size="small" danger disabled={detailsMutating && !disablingCodeIds.has(item.id)} loading={disablingCodeIds.has(item.id)} icon={<Ban className="size-3.5" />} aria-label="禁用兑换码" />
                    </Popconfirm>
                ) : (
                    <span className="text-xs text-foreground/35">--</span>
                ),
        },
    ];

    return (
        <Modal
            title={batchSummary ? `兑换码明细 · ${batchSummary.note || formatTime(batchSummary.createdAt)}` : "兑换码明细"}
            open={Boolean(batch)}
            onCancel={() => {
                if (!detailsMutating) onClose();
            }}
            destroyOnHidden
            mask={{ closable: !detailsMutating }}
            keyboard={!detailsMutating}
            closable={!detailsMutating}
            footer={
                <Space>
                    <Button icon={<Copy className="size-4" />} disabled={loading || detailsMutating || !codes.some((item) => item.code)} onClick={() => void copyPage()}>
                        复制本页
                    </Button>
                    <Button type="primary" disabled={detailsMutating} onClick={onClose}>
                        关闭
                    </Button>
                </Space>
            }
            width={1080}
            rootClassName="admin-modal-root"
        >
            {!plaintextAvailable ? (
                <div className="admin-redemption-sensitive-notice is-warning">
                    {batchSummary?.codeSecretsClearedAt
                        ? `该批次结束已满 30 天，完整兑换码已于 ${formatTime(batchSummary.codeSecretsClearedAt)} 自动清除；尾号、核销状态和审计信息仍可查看，输入完整 32 位兑换码仍可精确核验。`
                        : "该批次没有可恢复的完整兑换码；尾号、核销状态和审计信息仍可查看，输入完整 32 位兑换码仍可精确核验。"}
                </div>
            ) : null}
            <div className="admin-redemption-detail-summary">
                <BatchStatusDistribution batch={batchSummary || batch || emptyBatchSummary} />
                <span>单码 {formatCredits(batchSummary?.amountMicrocredits ?? batch?.amountMicrocredits ?? 0)} 积分</span>
                <span>总数 {batchSummary?.count ?? batch?.count ?? 0}</span>
                <span>{redeemCapabilityLabel(batchSummary?.allowedCapability ?? batch?.allowedCapability)}</span>
                <span>{batchSummary?.onePerUser || batch?.onePerUser ? "每人限兑一次" : "不限核销次数"}</span>
                <span>{batchSummary?.expiresAt || batch?.expiresAt ? `到期 ${formatTime(batchSummary?.expiresAt || batch?.expiresAt)}` : "永久有效"}</span>
                <span>创建 {formatTime(batchSummary?.createdAt || batch?.createdAt)}</span>
                <code>批次 {String(batchSummary?.id || batch?.id || "").slice(0, 8)}</code>
            </div>
            <div className={`admin-modal-data-table-shell${detailsMutating ? " is-mutating" : ""}`}>
                <AdminDataTable
                    toolbar={
                        <Select<DetailStatus>
                            aria-label="按兑换码状态筛选"
                            className="w-32"
                            disabled={detailsMutating}
                            value={status}
                            onChange={(value) => {
                                setStatus(value);
                                setPage(1);
                            }}
                            options={(Object.entries(DETAIL_STATUS_LABELS) as Array<[DetailStatus, string]>).map(([value, label]) => ({ value, label }))}
                        />
                    }
                    toolbarActive={status !== "all"}
                    onReset={() => {
                        if (detailsMutating) return;
                        setStatus("all");
                        setPage(1);
                    }}
                    table={{ className: "app-data-table", rowKey: "id", size: "small", loading, columns, dataSource: codes, pagination: false, scroll: { x: 960 } }}
                    empty={<AdminTableEmpty filtered={status !== "all"} title={detailError ? "明细读取失败" : status === "all" ? "暂无兑换码" : undefined} description={detailError || undefined} />}
                    footer={
                        <PaginationBar
                            alwaysShow
                            current={page}
                            pageSize={pageSize}
                            total={total}
                            onChange={(nextPage, nextSize) => {
                                setPage(nextSize !== pageSize ? 1 : nextPage);
                                setPageSize(nextSize);
                            }}
                        />
                    }
                />
            </div>
        </Modal>
    );
}

const emptyBatchSummary: RedeemBatch = {
    id: "",
    amountMicrocredits: 0,
    count: 0,
    createdBy: "",
    fundingSource: "platform",
    totalMicrocredits: 0,
    createdAt: "",
    availableCount: 0,
    redeemedCount: 0,
    disabledCount: 0,
    expiredCount: 0,
};

export function renderCodeStatus(status: AdminRedeemCode["status"]) {
    const config: Record<AdminRedeemCode["status"], { label: string; tone: AdminStatusTone }> = {
        unused: { label: "可用", tone: "success" },
        redeemed: { label: "已核销", tone: "info" },
        disabled: { label: "已禁用", tone: "neutral" },
        expired: { label: "已过期", tone: "warning" },
    };
    const configForStatus = config[status] || { label: "未知状态", tone: "neutral" as const };
    return <AdminStatusBadge label={configForStatus.label} tone={configForStatus.tone} />;
}

function formatCodeStatusLabel(status: AdminRedeemCode["status"]) {
    return {
        unused: "可用",
        redeemed: "已核销",
        disabled: "已禁用",
        expired: "已过期",
    }[status];
}

export function isMutationResultUncertain(error: unknown) {
    if (!(error instanceof ApiError)) return true;
    return error.status === undefined || error.retryable || error.status >= 500;
}

function isRedeemCodeSearchCandidate(value: string) {
    const normalized = value.trim();
    return normalized.length >= 1 && normalized.length <= 32 && !/\s/.test(normalized);
}

function formatBatchDisableImpact(batch: RedeemBatch) {
    const availableCount = batch.availableCount ?? 0;
    const affectedMicrocredits = batch.amountMicrocredits * availableCount;
    const total = Number.isSafeInteger(affectedMicrocredits) ? `，面值合计 ${formatCredits(affectedMicrocredits)} 积分` : "";
    return `将禁用当前 ${availableCount} 个可用兑换码（单码 ${formatCredits(batch.amountMicrocredits)} 积分${total}）`;
}

export function formatTime(value?: string | null) {
    return value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "--";
}
