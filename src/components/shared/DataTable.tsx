"use client";

import React from 'react';
import styles from './DataTable.module.css';
import TableCheckbox from './TableCheckbox';
import TableRowActions from './TableRowActions';
import Pagination from './Pagination';
import Spinner from './Spinner';
import { useTableSelection } from '@/hooks/useTableSelection';
import type { ActionItem } from '@/types/shared';

// ─── Public Types ────────────────────────────────────────────────────────────

export type { Column, DataTableProps } from '@/types/shared';
import type { Column, DataTableProps } from '@/types/shared';

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * Generic, column-driven data table with built-in selection,
 * pagination, row actions, and empty-state handling.
 *
 * Below 640 px every row turns into a stacked card: the first column is the card title, the other columns
 * show as label and value pairs, and the actions menu sits in the top-right corner.
 *
 * Domain tables (e.g. UserTable, ForumTable) become thin wrappers
 * that provide `columns` and `getActions` — all structural
 * boilerplate lives here.
 *
 * @example
 * ```tsx
 * <DataTable
 *   data={users}
 *   columns={[
 *     { header: 'Name', render: (u) => u.name },
 *     { header: 'Email', render: (u) => u.email },
 *   ]}
 *   getActions={(u) => [
 *     { label: 'Edit', onClick: () => edit(u) },
 *   ]}
 *   emptyMessage="No users found."
 * />
 * ```
 */
function DataTable<T extends { id: string | number }>({
    data,
    columns,
    getActions,
    selectedIds,
    onSelect,
    onSelectAll,
    currentPage = 1,
    totalPages = 1,
    onPageChange,
    emptyMessage = 'No data found.',
    isLoading = false,
    className = '',
}: DataTableProps<T>) {
    const { allSelected, isIndeterminate } = useTableSelection(data, selectedIds);

    // The title column on phones: marked primary / mobileRole='title', otherwise the first.
    const titleIndex = Math.max(0, columns.findIndex((col) => col.primary || col.mobileRole === 'title'));

    // Status column on phones: explicit mobileRole='status' or first column named 'Status'.
    const explicitStatusIndex = columns.findIndex((col, idx) => idx !== titleIndex && col.mobileRole === 'status');
    const statusIndex = explicitStatusIndex !== -1
        ? explicitStatusIndex
        : columns.findIndex((col, idx) => idx !== titleIndex && col.header.trim().toLowerCase() === 'status');

    // Total columns = checkbox + user columns + optional actions column
    const totalColumns = columns.length + (onSelect ? 1 : 0) + (getActions ? 1 : 0);

    return (
        <div className={`${styles.tableContainer} ${className}`}>
            <div className={styles.tableScroll}>
            <table className={`${styles.table} table-sticky-header`}>
                <thead>
                    <tr>
                        {/* Select-all checkbox */}
                        {onSelect && (
                            <th className={styles.selectCell} style={{ width: '40px' }}>
                                <TableCheckbox
                                    checked={allSelected}
                                    onChange={() => onSelectAll?.()}
                                    indeterminate={isIndeterminate}
                                    disabled={!onSelectAll}
                                />
                            </th>
                        )}

                        {/* Column headers */}
                        {columns.map((col, idx) => (
                            <th key={idx} style={{ ...col.headerStyle, width: col.width }}>
                                {col.header}
                            </th>
                        ))}

                        {/* Actions header */}
                        {getActions && (
                            <th style={{ textAlign: 'right', paddingLeft: '0', width: '80px' }}>Actions</th>
                        )}
                    </tr>
                </thead>

                <tbody>
                    {data.map((item, rowIndex) => (
                        <tr
                            key={String(item.id)}
                            className={selectedIds?.has(String(item.id)) ? styles.rowSelected : ''}
                        >
                            {/* Row checkbox */}
                            {onSelect && (
                                <td className={styles.selectCell}>
                                    <TableCheckbox
                                        checked={selectedIds?.has(String(item.id)) || false}
                                        onChange={() => onSelect(String(item.id))}
                                    />
                                </td>
                            )}

                            {/* Data cells */}
                            {/* data-first, data-status, and data-meta drive the native list-item card layout on phones. */}
                            {columns.map((col, idx) => (
                                <td
                                    key={idx}
                                    style={col.cellStyle}
                                    data-label={col.header}
                                    data-first={idx === titleIndex ? '' : undefined}
                                    data-status={idx === statusIndex ? '' : undefined}
                                    data-meta={idx !== titleIndex && idx !== statusIndex ? '' : undefined}
                                >
                                    {col.render(item, rowIndex)}
                                </td>
                            ))}

                            {/* Forces metadata chips onto a new line below Row 1 on phones even when no Status column exists. */}
                            <td className={styles.mobileRowBreak} aria-hidden="true" />

                            {/* Row actions */}
                            {getActions && (() => {
                                const rowActions = getActions(item);
                                const clickableActions = rowActions.filter(
                                    (action): action is Exclude<ActionItem, { divider: true }> => !('divider' in action && action.divider)
                                );
                                return (
                                    <td className={styles.actionsCell} style={{ paddingLeft: '0', textAlign: 'right', width: '80px' }}>
                                        <div className={styles.actions}>
                                            <TableRowActions actions={rowActions} />
                                        </div>
                                        {clickableActions.length > 0 && (
                                            <div className={styles.mobileCardActions}>
                                                {clickableActions.map((action, actionIdx) => (
                                                    <button
                                                        key={actionIdx}
                                                        type="button"
                                                        disabled={action.disabled}
                                                        className={`${styles.mobileActionBtn} ${action.variant ? styles[`mobileAction_${action.variant}`] ?? '' : ''}`}
                                                        onClick={(e) => {
                                                            e.preventDefault();
                                                            e.stopPropagation();
                                                            if (!action.disabled) action.onClick();
                                                        }}
                                                    >
                                                        {action.icon && <span className={styles.mobileActionIcon}>{action.icon}</span>}
                                                        <span>{action.label}</span>
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </td>
                                );
                            })()}
                        </tr>
                    ))}

                    {/* Loading State */}
                    {isLoading && (
                        <tr>
                            <td colSpan={totalColumns} className={styles.emptyState} style={{ opacity: 0.5 }}>
                                <Spinner size={16} label="Loading data..." />
                            </td>
                        </tr>
                    )}

                    {/* Empty state */}
                    {!isLoading && data.length === 0 && (
                        <tr>
                            <td colSpan={totalColumns} className={styles.emptyState}>
                                {emptyMessage}
                            </td>
                        </tr>
                    )}
                </tbody>
            </table>
            </div>

            {/* Pagination */}
            {onPageChange && (
                <Pagination
                    currentPage={currentPage}
                    totalPages={totalPages}
                    onPageChange={onPageChange}
                />
            )}
        </div>
    );
}

export default DataTable;
