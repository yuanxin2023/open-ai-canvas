import type { ComponentProps } from "react";

// CSS grid changes the display of table elements, so provide their roles explicitly.
export const channelModelTableComponents = {
    table: (props: ComponentProps<"table">) => <table {...props} role="table" />,
    header: {
        wrapper: (props: ComponentProps<"thead">) => <thead {...props} role="rowgroup" />,
        row: (props: ComponentProps<"tr">) => <tr {...props} role="row" />,
        cell: (props: ComponentProps<"th">) => <th {...props} role="columnheader" />,
    },
    body: {
        wrapper: (props: ComponentProps<"tbody">) => <tbody {...props} role="rowgroup" />,
        row: (props: ComponentProps<"tr">) => <tr {...props} role="row" />,
        cell: (props: ComponentProps<"td">) => <td {...props} role="cell" />,
    },
};

export function channelModelColumn(title: string) {
    return { title, onCell: () => ({ "data-label": title, role: "cell" as const }) };
}
