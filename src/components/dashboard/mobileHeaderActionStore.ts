"use client";

import type { HeaderAction } from './PageHeader';

let currentPrimaryAction: HeaderAction | null = null;
const listeners = new Set<() => void>();

function emit() {
    listeners.forEach((listener) => listener());
}

/** Publishes or clears the active page's primary header action for the mobile appbar (< 640px). */
export function setMobileHeaderAction(action: HeaderAction | null) {
    currentPrimaryAction = action;
    emit();
}

export function subscribeMobileHeaderAction(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function getMobileHeaderActionSnapshot(): HeaderAction | null {
    return currentPrimaryAction;
}

export function getMobileHeaderActionServerSnapshot(): HeaderAction | null {
    return null;
}
