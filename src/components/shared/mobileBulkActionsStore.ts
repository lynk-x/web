"use client";

import type { BulkAction } from '@/types/shared';

export interface ActiveBulkActionsState {
    selectedCount: number;
    actions: BulkAction[];
    onCancel: () => void;
    itemTypeLabel: string;
}

let currentState: ActiveBulkActionsState | null = null;
const listeners = new Set<() => void>();

function emit() {
    listeners.forEach((listener) => listener());
}

/** Publishes or clears the currently active table bulk actions for the mobile appbar menu. */
export function setActiveBulkActions(next: ActiveBulkActionsState | null) {
    currentState = next;
    emit();
}

export function subscribeActiveBulkActions(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function getActiveBulkActionsSnapshot(): ActiveBulkActionsState | null {
    return currentState;
}

export function getActiveBulkActionsServerSnapshot(): ActiveBulkActionsState | null {
    return null;
}
