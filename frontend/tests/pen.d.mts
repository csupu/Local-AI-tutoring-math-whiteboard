import type { Page } from '@playwright/test';

type Point = [number, number];
export function write(latex: string, seed?: number, h?: number): Point[][];
export function draw(page: Page, strokes: Point[][], x: number, y: number): Promise<void>;
