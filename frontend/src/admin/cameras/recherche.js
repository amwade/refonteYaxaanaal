export const camTitle = (c) => [c.brand, c.model].filter(Boolean).join(' ') || 'Caméra';
export const scanUsable = (c) => c.onLan && !c.known && c.activated !== false;
