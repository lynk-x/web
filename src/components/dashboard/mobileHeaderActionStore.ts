"use client";

import type { HeaderAction } from './PageHeader';

let currentActions: HeaderAction[] = [];
const listeners = new Set<() => void>();

function emit() {
    listeners.forEach((listener) => listener());
}

/** Publishes or clears the active page's header actions for the mobile appbar (< 640px). */
export function setMobileHeaderActions(actions: HeaderAction[]) {
    currentActions = actions;
    emit();
}

export function subscribeMobileHeaderActions(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function getMobileHeaderActionsSnapshot(): HeaderAction[] {
    return currentActions;
}

const EMPTY_ACTIONS: HeaderAction[] = [];
export function getMobileHeaderActionsServerSnapshot(): HeaderAction[] {
    return EMPTY_ACTIONS;
}
