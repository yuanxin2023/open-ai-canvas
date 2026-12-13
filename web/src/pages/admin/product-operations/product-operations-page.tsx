import { App, Button, DatePicker, Form, Input, InputNumber, Tabs } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import type { ColumnsType } from "antd/es/table";
import { Plus, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { CreditProductCard, type CreditProductCardData } from "@/components/payments/credit-product-card";
import { formatCredits } from "@/constant/credits";
import { topupSaleDescription } from "@/lib/topup-sale-policy";
import { Select } from "@/components/ui/base/select";
import { AdminPageFrame } from "@/pages/admin/components/admin-shell";
import { AdminDataTable, AdminStatusBadge, AdminTableEmpty } from "@/pages/admin/components/admin-ui";
import { Switch } from "@/pages/admin/ui/controls";
import { AdminModal } from "@/pages/admin/ui/overlays";
import { createAdminTopupProduct, deleteAdminTopupProduct, listAdminTopupProducts, updateAdminTopupProduct, type TopupProduct } from "@/services/api/payments";

import "./product-operations-page.css";
import { MembershipCardsPanel } from "../payments/membership-cards-panel";
import { PaymentPromotionPanel } from "./payment-promotion-panel";

type ProductFormValues = {
    name: string;
    description?: string;
    benefits?: string;
    ribbonText?: string;
    badgeText?: string;
    compareAmountYuan?: number;
    priceCaption?: string;
    quotaCaption?: string;
    quotaDetail?: string;
    actionText?: string;
    accentColor: string;
    featured: boolean;
    amountYuan: number;
    credits: number;
    dailyCheckin: number;
    checkinDays: number;
    checkinCreditExpiryDays: number;
    enabled: boolean;
    sortOrder: number;
    saleStrategy: TopupProduct["saleStrategy"];
    periodDays?: number;
    periodPurchaseLimit?: number;
    stockTotal?: number;
    saleStartAt?: Dayjs;
    saleEndAt?: Dayjs;
};

export default function ProductOperationsPage() {
    const { message } = App.useApp();
    const [products, setProducts] = useState<TopupProduct[]>([]);
    const [loading, setLoading] = useState(true);
    const [productDrawer, setProductDrawer] = useState<TopupProduct | null | undefined>();
    const [productSaving, setProductSaving] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState<TopupProduct | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [editorTab, setEditorTab] = useState("copy");
    const [activeTab, setActiveTab] = useState("products");
    const [promotionReloadKey, setPromotionReloadKey] = useState(0);
    const [productForm] = Form.useForm<ProductFormValues>();
    const watchedProduct = Form.useWatch([], productForm) as ProductFormValues | undefined;
    const productPreview = useMemo<CreditProductCardData>(() => {
        const amountYuan = finiteNumber(watchedProduct?.amountYuan, productDrawer?.amountFen ? productDrawer.amountFen / 100 : 10);
        const credits = finiteNumber(watchedProduct?.credits, productDrawer?.creditsMicrocredits ? productDrawer.creditsMicrocredits / 1_000_000 : 10);
        return {
            id: productDrawer?.id || "admin-product-preview",
            name: watchedProduct?.name?.trim() || "套餐名称",
            description: watchedProduct?.description?.trim(),
            benefits: watchedProduct?.benefits,
            ribbonText: watchedProduct?.ribbonText,
            badgeText: watchedProduct?.badgeText,
            compareAmountFen: Math.round(finiteNumber(watchedProduct?.compareAmountYuan, 0) * 100),
            priceCaption: watchedProduct?.priceCaption,
            quotaCaption: watchedProduct?.quotaCaption,
            quotaDetail: watchedProduct?.quotaDetail,
            actionText: watchedProduct?.actionText,
            accentColor: watchedProduct?.accentColor,
            featured: watchedProduct?.featured,
            amountFen: Math.max(0, Math.round(amountYuan * 100)),
            creditsMicrocredits: Math.max(0, Math.round(credits * 1_000_000)),
            dailyCheckinMicrocredits: Math.round(finiteNumber(watchedProduct?.dailyCheckin, 0) * 1_000_000),
            checkinDurationDays: finiteNumber(watchedProduct?.checkinDays, 0),
        };
    }, [productDrawer, watchedProduct]);
    const productPreviewMaxCredits = useMemo(
        () => products.reduce((maximum, product) => (product.enabled && product.id !== productPreview.id ? Math.max(maximum, product.creditsMicrocredits) : maximum), productPreview.creditsMicrocredits),
        [productPreview, products],
    );

    const loadProducts = async () => {
        setLoading(true);
        try {
            const result = await listAdminTopupProducts();
            setProducts(result.products);
        } catch (error) {
            message.error(error instanceof Error ? error.message : "读取充值商品失败");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadProducts();
    }, []);

    const openProduct = (product?: TopupProduct) => {
        setEditorTab("copy");
        productForm.resetFields();
        productForm.setFieldsValue(
            product
                ? {
                      name: product.name,
                      description: product.description,
                      benefits: product.benefits,
                      ribbonText: product.ribbonText,
                      badgeText: product.badgeText,
                      compareAmountYuan: product.compareAmountFen / 100,
                      priceCaption: product.priceCaption,
                      quotaCaption: product.quotaCaption,
                      quotaDetail: product.quotaDetail,
                      actionText: product.actionText || "立即购买",
                      accentColor: product.accentColor || "#D8FF4F",
                      featured: product.featured,
                      amountYuan: product.amountFen / 100,
                      credits: product.creditsMicrocredits / 1_000_000,
                      dailyCheckin: (product.dailyCheckinMicrocredits ?? 0) / 1_000_000,
                      checkinDays: product.checkinDurationDays ?? 0,
                      checkinCreditExpiryDays: product.checkinCreditExpiryDays ?? 0,
                      enabled: product.enabled,
                      sortOrder: product.sortOrder,
                      saleStrategy: product.saleStrategy || "unlimited",
                      periodDays: product.periodDays,
                      periodPurchaseLimit: product.periodPurchaseLimit,
                      stockTotal: product.stockTotal,
                      saleStartAt: product.saleStartAt ? dayjs(product.saleStartAt) : undefined,
                      saleEndAt: product.saleEndAt ? dayjs(product.saleEndAt) : undefined,
                  }
                : {
                      enabled: true,
                      featured: false,
                      accentColor: "#D8FF4F",
                      sortOrder: products.length * 10,
                      amountYuan: 10,
                      credits: 10,
                      dailyCheckin: 0,
                      checkinDays: 0,
                      checkinCreditExpiryDays: 0,
                      quotaCaption: "到账积分",
                      actionText: "立即购买",
                      saleStrategy: "unlimited",
                  },
        );
        setProductDrawer(product || null);
    };

    const saveProduct = async () => {
        if (productDrawer === undefined) return;
        let values: ProductFormValues;
        try {
            values = await productForm.validateFields();
        } catch (error) {
            const firstField = (error as { errorFields?: { name: (string | number)[] }[] }).errorFields?.[0]?.name[0];
            if (firstField) {
                const pricingFields = ["amountYuan", "compareAmountYuan", "credits", "dailyCheckin", "checkinDays", "checkinCreditExpiryDays"];
                const salesFields = ["saleStrategy", "periodDays", "periodPurchaseLimit", "stockTotal", "saleStartAt", "saleEndAt", "sortOrder", "enabled"];
                setEditorTab(pricingFields.includes(String(firstField)) ? "pricing" : salesFields.includes(String(firstField)) ? "sales" : "copy");
            }
            return;
        }
        const input = {
            name: values.name.trim(),
            description: values.description?.trim(),
            benefits: values.benefits?.trim(),
            ribbonText: values.ribbonText?.trim() || "",
            badgeText: values.badgeText?.trim() || "",
            compareAmountFen: Math.round((values.compareAmountYuan || 0) * 100),
            priceCaption: values.priceCaption?.trim() || "",
            quotaCaption: values.quotaCaption?.trim() || "",
            quotaDetail: values.quotaDetail?.trim() || "",
            actionText: values.actionText?.trim() || "",
            accentColor: values.accentColor.toUpperCase(),
            featured: values.featured || false,
            amountFen: Math.round(values.amountYuan * 100),
            creditsMicrocredits: Math.round(values.credits * 1_000_000),
            dailyCheckinMicrocredits: Math.round(values.dailyCheckin * 1_000_000),
            checkinDurationDays: values.dailyCheckin > 0 ? values.checkinDays : 0,
            checkinCreditExpiryDays: values.dailyCheckin > 0 ? values.checkinCreditExpiryDays : 0,
            enabled: values.enabled,
            sortOrder: values.sortOrder || 0,
            saleStrategy: values.saleStrategy || "unlimited",
            periodDays: values.periodDays || 0,
            periodPurchaseLimit: values.periodPurchaseLimit || 0,
            stockTotal: values.stockTotal || 0,
            saleStartAt: values.saleStartAt?.toISOString(),
            saleEndAt: values.saleEndAt?.toISOString(),
        };
        setProductSaving(true);
        try {
            if (productDrawer) await updateAdminTopupProduct(productDrawer.id, input);
            else await createAdminTopupProduct(input);
            message.success(productDrawer ? "充值商品已更新" : "充值商品已创建");
            setProductDrawer(undefined);
            await loadProducts();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "保存充值商品失败");
        } finally {
            setProductSaving(false);
        }
    };

    const deleteProduct = async () => {
        if (!deleteTarget || deleting) return;
        setDeleting(true);
        try {
            await deleteAdminTopupProduct(deleteTarget.id);
            setProducts((current) => current.filter((product) => product.id !== deleteTarget.id));
            setDeleteTarget(null);
            message.success("商品已删除");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "删除商品失败");
        } finally {
            setDeleting(false);
        }
    };

    const productColumns: ColumnsType<TopupProduct> = [
        {
            title: "商品",
            key: "name",
            render: (_, product) => (
                <div>
                    <div className="font-medium">{product.name}</div>
                    <div className="mt-0.5 text-xs text-foreground/45">{product.description || "无说明"}</div>
                </div>
            ),
        },
        {
            title: "售价 / 活动价",
            dataIndex: "amountFen",
            width: 150,
            align: "right",
            render: (value, product) => (
                <div className="text-right">
                    <div className="font-medium tabular-nums">¥ {(value / 100).toFixed(2)}</div>
                    {product.compareAmountFen > 0 ? <div className="mt-0.5 text-xs text-foreground/45 tabular-nums">常规 ¥ {(product.compareAmountFen / 100).toFixed(2)}</div> : null}
                </div>
            ),
        },
        {
            title: "到账权益",
            dataIndex: "creditsMicrocredits",
            width: 180,
            align: "right",
            render: (value, product) => (
                <div className="tabular-nums">
                    {formatCredits(value)} 积分
                    {(product.dailyCheckinMicrocredits ?? 0) > 0 && (
                        <div className="text-xs">
                            签到 {formatCredits(product.dailyCheckinMicrocredits!)} / 天 · {product.checkinDurationDays} 天
                        </div>
                    )}
                </div>
            ),
        },
        { title: "排序", dataIndex: "sortOrder", width: 90, align: "center" },
        { title: "售卖策略", key: "sale", width: 190, render: (_, product) => (product.saleStrategy === "inventory" ? `库存 ${product.stockRemaining ?? 0} / ${product.stockTotal ?? 0}` : topupSaleDescription(product)) },
        {
            title: "状态",
            dataIndex: "enabled",
            width: 100,
            align: "center",
            render: (value, product) => <AdminStatusBadge label={!value ? "已停用" : product.canPurchase ? "销售中" : "暂不可购买"} tone={value && product.canPurchase ? "success" : "neutral"} />,
        },
        {
            title: "操作",
            key: "actions",
            width: 150,
            align: "center",
            render: (_, product) => (
                <div className="flex items-center justify-center gap-2">
                    <Button size="small" onClick={() => openProduct(product)}>
                        编辑
                    </Button>
                    <Button size="small" danger onClick={() => setDeleteTarget(product)}>
                        删除
                    </Button>
                </div>
            ),
        },
    ];

    return (
        <AdminPageFrame
            title="商品管理"
            description="管理面向用户销售的充值套餐"
            actions={
                <Button icon={<RefreshCw className="size-4" />} loading={activeTab === "products" && loading} onClick={() => (activeTab === "products" ? void loadProducts() : setPromotionReloadKey((value) => value + 1))}>
                    刷新
                </Button>
            }
            scroll
        >
            <Tabs
                activeKey={activeTab}
                onChange={setActiveTab}
                items={[
                    {
                        key: "products",
                        label: "商品管理",
                        children: (
                            <AdminDataTable
                                toolbar={<span />}
                                trailing={
                                    <Button type="primary" className="admin-toolbar-primary-action" icon={<Plus className="size-4" />} onClick={() => openProduct()}>
                                        新增商品
                                    </Button>
                                }
                                table={{ rowKey: "id", loading, columns: productColumns, dataSource: products.filter((product) => product.kind !== "membership"), pagination: false, scroll: { x: 1010 } }}
                                empty={<AdminTableEmpty title="还没有充值商品" />}
                            />
                        ),
                    },
                    {
                        key: "membership",
                        label: "会员卡",
                        children: <MembershipCardsPanel products={products} loading={loading} defaultCurrency="CNY" reload={loadProducts} />,
                    },
                    {
                        key: "promotion",
                        label: "促销优惠",
                        children: <PaymentPromotionPanel reloadKey={promotionReloadKey} />,
                    },
                ]}
            />

            <AdminModal
                title="删除商品"
                open={deleteTarget !== null}
                okText="确认删除"
                cancelText="取消"
                okButtonProps={{ danger: true }}
                confirmLoading={deleting}
                closable={!deleting}
                maskClosable={!deleting}
                keyboard={!deleting}
                cancelButtonProps={{ disabled: deleting }}
                onCancel={() => {
                    if (!deleting) setDeleteTarget(null);
                }}
                onOk={() => void deleteProduct()}
            >
                <p>确认删除商品“{deleteTarget?.name}”？删除后将从商品列表移除，无法再次购买。</p>
                <p>已有订单继续处理，已到账积分和已购权益不受影响。</p>
            </AdminModal>
            <AdminModal
                centered
                title={
                    <div>
                        {productDrawer ? "编辑充值商品" : "新增充值商品"}
                        <p className="admin-payment-product-subtitle">配置展示文案、价格与权益</p>
                    </div>
                }
                width="min(1320px, calc(100vw - 32px))"
                open={productDrawer !== undefined}
                rootClassName="admin-payment-product-modal"
                closable={!productSaving}
                keyboard={!productSaving}
                maskClosable={!productSaving}
                onCancel={() => setProductDrawer(undefined)}
                footer={
                    <div className="flex justify-end gap-2">
                        <Button disabled={productSaving} onClick={() => setProductDrawer(undefined)}>
                            取消
                        </Button>
                        <Button type="primary" loading={productSaving} onClick={() => void saveProduct()}>
                            保存商品
                        </Button>
                    </div>
                }
            >
                <Form form={productForm} layout="vertical" requiredMark="optional">
                    <div className="admin-payment-product-editor-layout">
                        <div className="admin-payment-product-editor-fields">
                            <Tabs
                                activeKey={editorTab}
                                onChange={setEditorTab}
                                items={[
                                    {
                                        key: "copy",
                                        label: "卡片文案",
                                        forceRender: true,
                                        children: (
                                            <>
                                                <section className="admin-payment-product-section">
                                                    <h3>基本文案</h3>
                                                    <Form.Item name="name" label="商品名称" rules={[{ required: true, max: 120 }]}>
                                                        <Input placeholder="例如：100 积分" />
                                                    </Form.Item>
                                                    <Form.Item name="description" label="商品说明" rules={[{ max: 500 }]}>
                                                        <Input placeholder="留空不显示" />
                                                    </Form.Item>
                                                    <div className="grid grid-cols-2 gap-x-5">
                                                        <Form.Item name="ribbonText" label="顶部横幅" rules={[{ max: 120 }]}>
                                                            <Input placeholder="留空不显示" />
                                                        </Form.Item>
                                                        <Form.Item name="badgeText" label="标题角标" rules={[{ max: 80 }]}>
                                                            <Input placeholder="留空不显示" />
                                                        </Form.Item>
                                                    </div>
                                                </section>
                                                <section className="admin-payment-product-section">
                                                    <h3>价格与按钮</h3>
                                                    <Form.Item name="priceCaption" label="价格补充说明" rules={[{ max: 240 }]} extra="留空不显示，不自动生成单价说明。">
                                                        <Input placeholder="例如：一次购买，积分即时到账" />
                                                    </Form.Item>
                                                    <Form.Item name="actionText" label="购买按钮文字" rules={[{ required: true, whitespace: true, max: 80, message: "请填写购买按钮文字" }]}>
                                                        <Input placeholder="立即购买" />
                                                    </Form.Item>
                                                </section>
                                                <section className="admin-payment-product-section">
                                                    <h3>积分与权益说明</h3>
                                                    <div className="grid grid-cols-2 gap-x-5">
                                                        <Form.Item name="quotaCaption" label="积分区标题" rules={[{ max: 120 }]}>
                                                            <Input placeholder="留空不显示" />
                                                        </Form.Item>
                                                        <Form.Item name="quotaDetail" label="积分区补充说明" rules={[{ max: 240 }]}>
                                                            <Input placeholder="例如：可用于图片、视频与文本生成" />
                                                        </Form.Item>
                                                    </div>
                                                    <Form.Item name="benefits" label="套餐权益 · 每行一项" rules={[{ max: 1000 }]} extra="用户端商品卡片会将每一行显示为一条勾选说明；留空则不显示权益区域。">
                                                        <Input.TextArea rows={4} placeholder={"例如：\n支持图片与文本生成\n支付成功后积分自动到账"} />
                                                    </Form.Item>
                                                    <p className="admin-payment-product-hint">选填文案留空即隐藏，不自动生成说明。签到文案如需展示，请自行填写在商品说明或套餐权益中。</p>
                                                </section>
                                                <details className="admin-payment-product-appearance">
                                                    <summary>
                                                        外观设置 <span>推荐样式、主题色</span>
                                                    </summary>
                                                    <div className="grid grid-cols-2 gap-x-5">
                                                        <Form.Item name="featured" label="推荐套餐" valuePropName="checked" extra="控制卡片强调样式；横幅文字由上方字段独立设置。">
                                                            <Switch />
                                                        </Form.Item>
                                                        <Form.Item name="accentColor" label="套餐主题色" rules={[{ required: true }, { pattern: /^#[0-9a-fA-F]{6}$/, message: "请选择 6 位十六进制颜色" }]} extra="用于推荐顶栏、边框、角标和购买按钮。">
                                                            <Input type="color" className="admin-payment-product-color-input" />
                                                        </Form.Item>
                                                    </div>
                                                </details>
                                            </>
                                        ),
                                    },
                                    {
                                        key: "pricing",
                                        label: "价格与权益",
                                        forceRender: true,
                                        children: (
                                            <>
                                                <section className="admin-payment-product-section">
                                                    <h3>价格与到账积分</h3>
                                                    <div className="grid grid-cols-2 gap-x-5">
                                                        <Form.Item name="amountYuan" label="售价 / 活动价（元）" extra="未配置划线对比价时始终按此价格成交。" rules={[{ required: true }, { type: "number", min: 0.01, max: 1_000_000 }]}>
                                                            <InputNumber min={0.01} max={1_000_000} precision={2} className="w-full" />
                                                        </Form.Item>
                                                        <Form.Item
                                                            name="compareAmountYuan"
                                                            label="划线对比价 / 常规价（元）"
                                                            extra="配置后，限时活动外将按此价格成交；活动期间按售价成交。"
                                                            rules={[
                                                                { type: "number", min: 0, max: 1_000_000 },
                                                                { validator: (_, value) => (!value || value > Number(productForm.getFieldValue("amountYuan")) ? Promise.resolve() : Promise.reject(new Error("对比价须高于售价"))) },
                                                            ]}
                                                        >
                                                            <InputNumber min={0} max={1_000_000} precision={2} className="w-full" />
                                                        </Form.Item>
                                                    </div>
                                                    <Form.Item
                                                        name="credits"
                                                        label="到账积分"
                                                        rules={[
                                                            { required: true },
                                                            {
                                                                validator: (_, value) => {
                                                                    const credits = Number(value);
                                                                    const microcredits = Math.round(credits * 1_000_000);
                                                                    return Number.isFinite(credits) && credits >= 0.01 && credits <= 1_000_000_000 && Number.isSafeInteger(microcredits)
                                                                        ? Promise.resolve()
                                                                        : Promise.reject(new Error("请输入 0.01 至 10 亿之间且可安全处理的积分"));
                                                                },
                                                            },
                                                        ]}
                                                    >
                                                        <InputNumber min={0.01} max={1_000_000_000} precision={2} className="w-full" />
                                                    </Form.Item>
                                                </section>
                                                <section className="admin-payment-product-section">
                                                    <h3>签到权益</h3>
                                                    <div className="grid grid-cols-2 gap-x-5">
                                                        <Form.Item name="dailyCheckin" label="每日签到积分" extra="0 表示不赠送。到账后生效，多个有效权益取最高额度，不叠加。" rules={[{ required: true, type: "number", min: 0, max: 100_000 }]}>
                                                            <InputNumber className="w-full" min={0} max={100_000} precision={2} />
                                                        </Form.Item>
                                                        <Form.Item
                                                            name="checkinDays"
                                                            label="签到权益有效天数"
                                                            dependencies={["dailyCheckin"]}
                                                            rules={[
                                                                { required: true, type: "number", min: 0, max: 3650 },
                                                                ({ getFieldValue }) => ({ validator: (_, value) => (getFieldValue("dailyCheckin") > 0 && !(value >= 1) ? Promise.reject(new Error("开启签到权益须填写 1 至 3650 天")) : Promise.resolve()) }),
                                                            ]}
                                                        >
                                                            <InputNumber className="w-full" min={0} max={3650} precision={0} />
                                                        </Form.Item>
                                                    </div>
                                                    <Form.Item
                                                        name="checkinCreditExpiryDays"
                                                        label="签到积分有效期（天）"
                                                        extra="0 表示永久有效。每次签到领取后开始计时，到期清除未使用的签到积分，不影响充值积分。"
                                                        rules={[{ required: true, type: "integer", min: 0, max: 3650 }]}
                                                    >
                                                        <InputNumber className="w-full" min={0} max={3650} precision={0} />
                                                    </Form.Item>
                                                    <p className="admin-payment-product-hint">签到权益天数控制可领取期限，积分有效期控制领取后的保留期限。已购权益继续按订单快照履约，修改不影响已有订单。</p>
                                                </section>
                                            </>
                                        ),
                                    },
                                    {
                                        key: "sales",
                                        label: "上架设置",
                                        forceRender: true,
                                        children: (
                                            <>
                                                <section className="admin-payment-product-section">
                                                    <h3>销售与限购</h3>
                                                    <Form.Item name="saleStrategy" label="售卖策略" rules={[{ required: true }]}>
                                                        <Select
                                                            options={[
                                                                { value: "unlimited", label: "不限量（默认）" },
                                                                { value: "periodic", label: "滚动周期限购" },
                                                                { value: "inventory", label: "限量库存" },
                                                                { value: "timed", label: "定时售卖" },
                                                            ]}
                                                        />
                                                    </Form.Item>
                                                    {watchedProduct?.saleStrategy === "periodic" ? (
                                                        <div className="grid grid-cols-2 gap-3">
                                                            <Form.Item name="periodDays" label="滚动天数" rules={[{ required: true }, { type: "number", min: 1, max: 3650 }]}>
                                                                <InputNumber min={1} max={3650} precision={0} className="w-full" />
                                                            </Form.Item>
                                                            <Form.Item name="periodPurchaseLimit" label="每用户限购次数" extra="待支付及未确认关单占用名额。" rules={[{ required: true }, { type: "number", min: 1, max: 100000 }]}>
                                                                <InputNumber min={1} max={100000} precision={0} className="w-full" />
                                                            </Form.Item>
                                                        </div>
                                                    ) : null}
                                                    {watchedProduct?.saleStrategy === "inventory" ? (
                                                        <Form.Item name="stockTotal" label="总库存" extra="库存扣除已售和未决占用；有未决库存订单时不能切换策略。" rules={[{ required: true }, { type: "number", min: 1, max: 9_000_000_000 }]}>
                                                            <InputNumber min={1} max={9_000_000_000} precision={0} className="w-full" />
                                                        </Form.Item>
                                                    ) : null}
                                                    {watchedProduct?.saleStrategy === "timed" ? (
                                                        <div className="grid grid-cols-2 gap-3">
                                                            <Form.Item name="saleStartAt" label="开始发售" rules={[{ required: true }]}>
                                                                <DatePicker showTime className="w-full" />
                                                            </Form.Item>
                                                            <Form.Item name="saleEndAt" label="结束发售" rules={[{ required: true }]}>
                                                                <DatePicker showTime className="w-full" />
                                                            </Form.Item>
                                                        </div>
                                                    ) : null}
                                                </section>
                                                <section className="admin-payment-product-section">
                                                    <h3>上架与排序</h3>
                                                    <div className="grid grid-cols-2 gap-x-5">
                                                        <Form.Item name="sortOrder" label="排序" rules={[{ required: true }]}>
                                                            <InputNumber precision={0} className="w-full" />
                                                        </Form.Item>
                                                        <Form.Item name="enabled" label="上架销售" valuePropName="checked">
                                                            <Switch />
                                                        </Form.Item>
                                                    </div>
                                                </section>
                                            </>
                                        ),
                                    },
                                ]}
                            />
                        </div>
                        <aside className="admin-payment-product-preview" aria-label="前端支付套餐卡片预览">
                            <header>
                                <div>
                                    <strong>前端卡片实时预览</strong>
                                    <span>左侧修改后同步预览</span>
                                </div>
                                <span className="admin-payment-product-preview-status">{watchedProduct?.enabled === false ? "未上架" : "上架后展示"}</span>
                            </header>
                            <div className="admin-payment-product-preview-card">
                                <CreditProductCard product={productPreview} maxCreditsMicrocredits={productPreviewMaxCredits} preview />
                            </div>
                            <p>售价与到账积分在「价格与权益」中设置。</p>
                        </aside>
                    </div>
                </Form>
            </AdminModal>
        </AdminPageFrame>
    );
}

function finiteNumber(value: unknown, fallback: number) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}
