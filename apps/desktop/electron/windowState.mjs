import fs from "fs";
import path from "path";

const DEFAULT_WIDTH = 1240;
const DEFAULT_HEIGHT = 820;
const MIN_WIDTH = 420;
const MIN_HEIGHT = 620;

export function clampWindowBounds(bounds = {}, workArea = null) {
    const rawW = Number(bounds.width);
    const rawH = Number(bounds.height);
    let width = Number.isFinite(rawW)
        ? Math.max(MIN_WIDTH, Math.round(rawW))
        : DEFAULT_WIDTH;
    let height = Number.isFinite(rawH)
        ? Math.max(MIN_HEIGHT, Math.round(rawH))
        : DEFAULT_HEIGHT;

    let x = Number.isFinite(Number(bounds.x)) ? Math.round(Number(bounds.x)) : undefined;
    let y = Number.isFinite(Number(bounds.y)) ? Math.round(Number(bounds.y)) : undefined;

    if (workArea && Number.isFinite(workArea.width) && Number.isFinite(workArea.height)) {
        width = Math.min(width, Math.max(MIN_WIDTH, workArea.width));
        height = Math.min(height, Math.max(MIN_HEIGHT, workArea.height));

        const minX = Number(workArea.x) || 0;
        const minY = Number(workArea.y) || 0;
        const maxX = minX + workArea.width - width;
        const maxY = minY + workArea.height - height;

        if (x !== undefined) {
            x = Math.min(Math.max(x, minX), Math.max(minX, maxX));
        }
        if (y !== undefined) {
            y = Math.min(Math.max(y, minY), Math.max(minY, maxY));
        }
    }

    return {
        width,
        height,
        ...(x !== undefined ? { x } : {}),
        ...(y !== undefined ? { y } : {}),
        isMaximized: Boolean(bounds.isMaximized),
    };
}

export function loadWindowState(filePath, workArea = null) {
    try {
        const raw = fs.readFileSync(filePath, "utf8");
        const parsed = JSON.parse(raw);
        return clampWindowBounds(parsed, workArea);
    } catch {
        return clampWindowBounds({}, workArea);
    }
}

export function saveWindowState(filePath, bounds) {
    try {
        const dir = path.dirname(filePath);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(filePath, JSON.stringify(bounds, null, 2), "utf8");
        return true;
    } catch {
        return false;
    }
}
