import { Button } from "antd";
import { useRef, useState, type ReactNode } from "react";
import { AppDrawer } from "@/components/ui/product/app-drawer";

export function AccessSettingsDrawer({ title, open, dirty, busy, onClose, onDiscard, footer, children }: { title: string; open: boolean; dirty: boolean; busy: boolean; onClose: () => void; onDiscard: () => void; footer: ReactNode; children: ReactNode }) {
    const [confirming, setConfirming] = useState(false);
    const closeTrigger = useRef<HTMLElement | null>(null);
    const close = () => {
        if (busy) return;
        if (!dirty) {
            setConfirming(false);
            onClose();
            return;
        }
        if (confirming) return;
        closeTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setConfirming(true);
    };
    return (
        <AppDrawer
            title={`配置${title}`}
            open={open}
            onClose={close}
            closable={{ placement: "end" }}
            size="min(560px, 100vw)"
            forceRender
            destroyOnHidden={false}
            rootClassName="admin-drawer admin-access-drawer"
            className="admin-drawer-panel"
            footer={
                <div className="admin-access-drawer-footer">
                    {confirming && dirty ? (
                        <>
                            <span role="alert">放弃{title}的未保存修改？</span>
                            <Button
                                autoFocus
                                onClick={() => {
                                    setConfirming(false);
                                    window.requestAnimationFrame(() => closeTrigger.current?.focus());
                                }}
                            >
                                继续编辑
                            </Button>
                            <Button
                                danger
                                disabled={busy}
                                onClick={() => {
                                    setConfirming(false);
                                    onDiscard();
                                    onClose();
                                }}
                            >
                                放弃并关闭
                            </Button>
                        </>
                    ) : (
                        footer
                    )}
                </div>
            }
        >
            {children}
        </AppDrawer>
    );
}
