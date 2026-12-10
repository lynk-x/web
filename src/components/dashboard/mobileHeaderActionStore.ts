"use client";

import { useEffect, useRef } from 'react';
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

/**
 * Registers page actions for the mobile appbar (< 640px) when actions live outside `PageHeader`
 * (e.g. in `TableToolbar` on System Dashboard pages).
 */
export function useMobileHeaderActions(actions: HeaderAction[], deps: React.DependencyList) {
    // Keep the latest action handlers in a ref so callers don't trigger stale closures
    // when state changes without a dependency array update.
    const latestActionsRef = useRef(actions);
    latestActionsRef.current = actions;

    useEffect(() => {
        const wrapped = actions.map((action, idx) => ({
            ...action,
            onClick: action.onClick
                ? (e: React.FormEvent) => latestActionsRef.current[idx]?.onClick?.(e)
                : undefined,
        }));
        setMobileHeaderActions(wrapped);
        return () => {
            setMobileHeaderActions([]);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, deps);
}
