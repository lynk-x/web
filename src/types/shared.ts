/**
 * Shared component types.
 *
 * Types used by reusable shared/ui components across the dashboard.
 * Components re-export these for backward compatibility.
 */

import type React from 'react';

/** The dashboard modes the sidebar can display. */
export type DashboardMode = 'events' | 'ads' | 'admin' | 'system';


/** Available badge colour variants. */
export type BadgeVariant = 'success' | 'warning' | 'error' | 'info' | 'subtle' | 'primary' | 'neutral';

/** A bulk-action button rendered when rows are selected. */
export interface BulkAction {
    label: string;
    onClick: () => void;
    variant?: 'default' | 'danger' | 'success' | 'primary';
    icon?: React.ReactNode;
}

/**
 * A single action inside a table row's action menu.
 * Use `{ divider: true }` for a visual separator.
 */
export type ActionItem =
    | { divider: true }
    | {
        label: string;
        icon?: React.ReactNode;
        onClick: () => void;
        variant?: 'default' | 'danger' | 'success' | 'primary';
        disabled?: boolean;
        divider?: never;
    };

/** Toast notification type. */
export type ToastType = 'success' | 'error' | 'info' | 'warning';

/** A column definition for `DataTable`. */
export interface Column<T> {
    /** Text shown in the `<th>` header cell. */
    header: string;
    /** Renders the cell content for a given row. */
    render: (item: T, index: number) => React.ReactNode;
    /** Optional inline styles applied to the `<th>` element. */
    headerStyle?: React.CSSProperties;
    /** Optional inline styles applied to the `<td>` element. */
    cellStyle?: React.CSSProperties;
    /** Optional explicit width for the column (e.g. '200px' or '15%'). */
    width?: string;
    /** Marks this column as the card title on phones, where rows stack as cards. Defaults to the first column. */
    primary?: boolean;
    /** Optional mobile card slot hint ('title' | 'status' | 'meta'). Defaults to auto-detecting 'Status'. */
    mobileRole?: 'title' | 'status' | 'meta';
}

/** Props for the generic `DataTable` component. */
export interface DataTableProps<T extends { id: string | number }> {
    /** Array of data rows to display. */
    data: T[];
    /** Column definitions — order determines render order. */
    columns: Column<T>[];
    /** Per-row action menu items (rendered via `TableRowActions`). */
    getActions?: (item: T) => ActionItem[];
    /** Currently-selected row IDs (controlled externally). */
    selectedIds?: Set<string>;
    /** Called when a single row's checkbox is toggled. */
    onSelect?: (id: string) => void;
    /** Called when the "select all" header checkbox is toggled. */
    onSelectAll?: () => void;
    /** Current page number (1-indexed). */
    currentPage?: number;
    /** Total number of pages. */
    totalPages?: number;
    /** Called when the user navigates to a different page. */
    onPageChange?: (page: number) => void;
    /** Message shown when `data` is empty. */
    emptyMessage?: string;
    /** Whether the table is in a loading state. */
    isLoading?: boolean;
    /** Optional additional CSS class on the outermost container. */
    className?: string;
}
