/** Two whiteboard shapes tldraw doesn't have: typeset mathematics, and tutor drawings. */

import katex from 'katex';
import { HTMLContainer, Rectangle2d, ShapeUtil, SVGContainer, T, useIsDarkMode, type TLBaseShape, type TLResizeInfo, resizeBox } from 'tldraw';
import type { Pt } from '../tutor/demo';

export type Ink = 'student' | 'blue' | 'red' | 'green' | 'amber' | 'grey';
const COLOURS: Record<Ink, [string, string]> = {
  student: ['#1b2a4a', '#f2f5ee'], blue: ['#2447b8', '#9db4ff'], red: ['#c2334d', '#ff9aa9'],
  green: ['#1f7a4d', '#7fd9a8'], amber: ['#9a5b00', '#f2c46d'], grey: ['#66738f', '#93a69c'],
};
export const colour = (ink: Ink, dark: boolean): string => COLOURS[ink][dark ? 1 : 0];

export type EquationShape = TLBaseShape<'equation', { latex: string; w: number; h: number; size: number; ink: Ink }>;

const toHtml = (latex: string) => katex.renderToString(latex, { displayMode: true, throwOnError: false, trust: false, strict: false, output: 'html' });

/** Size of an equation on the board, measured with the fonts it will really use. */
export function measure(latex: string, size: number): { w: number; h: number } {
  const probe = document.createElement('div');
  probe.className = 'board-equation';
  probe.style.cssText = `position:absolute;visibility:hidden;width:max-content;font-size:${size}px`;
  probe.innerHTML = toHtml(latex);
  document.body.append(probe);
  const { width, height } = probe.getBoundingClientRect();
  probe.remove();
  return { w: Math.ceil(width) + 4, h: Math.ceil(height) + 4 };
}

export class EquationUtil extends ShapeUtil<EquationShape> {
  static override type = 'equation' as const;
  static override props = { latex: T.string, w: T.number, h: T.number, size: T.number, ink: T.literalEnum('student', 'blue', 'red', 'green', 'amber', 'grey') };
  override getDefaultProps = (): EquationShape['props'] => ({ latex: 'x', w: 40, h: 40, size: 28, ink: 'student' });
  override getGeometry = (s: EquationShape) => new Rectangle2d({ width: s.props.w, height: s.props.h, isFilled: true });
  override canResize = () => false;
  override hideResizeHandles = () => true;
  override canEdit = () => false;
  override component(s: EquationShape) {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- tldraw renders this method as a component
    const dark = useIsDarkMode();
    return (
      <HTMLContainer>
        <div className="board-equation" style={{ fontSize: s.props.size, color: colour(s.props.ink, dark) }} dangerouslySetInnerHTML={{ __html: toHtml(s.props.latex) }} />
      </HTMLContainer>
    );
  }
  override indicator = (s: EquationShape) => <rect width={s.props.w} height={s.props.h} rx={4} />;
}

export type Mark =
  | { k: 'path'; pts: Pt[]; ink: Ink; width?: number; dash?: boolean; arrow?: boolean; closed?: boolean }
  | { k: 'circle'; at: Pt; r: number; ink: Ink; fill?: boolean }
  | { k: 'text'; at: Pt; text: string; ink: Ink; anchor?: 'start' | 'middle' | 'end'; size?: number };
export type DrawingShape = TLBaseShape<'drawing', { w: number; h: number; vw: number; vh: number; marks: Mark[] }>;

function Marks({ marks, dark }: { marks: Mark[]; dark: boolean }) {
  return (
    <>
      {marks.map((m, i) => {
        const c = colour(m.ink, dark);
        if (m.k === 'circle') return <circle key={i} cx={m.at[0]} cy={m.at[1]} r={m.r} fill={m.fill ? c : 'none'} stroke={c} strokeWidth={2} />;
        if (m.k === 'text') {
          return <text key={i} x={m.at[0]} y={m.at[1]} fill={c} fontSize={m.size ?? 15} textAnchor={m.anchor ?? 'middle'} dominantBaseline="middle" fontFamily="'Atkinson Hyperlegible Next Variable', sans-serif">{m.text}</text>;
        }
        const d = m.pts.map((p, j) => `${j ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') + (m.closed ? ' Z' : '');
        const [a, b] = m.pts.slice(-2);
        const turn = b ? Math.atan2(b[1] - a[1], b[0] - a[0]) : 0;
        const tip = (o: number) => `L${(b[0] - 11 * Math.cos(turn + o)).toFixed(1)} ${(b[1] - 11 * Math.sin(turn + o)).toFixed(1)}`;
        return (
          <path key={i} d={d + (m.arrow && b ? ` M${b[0]} ${b[1]} ${tip(0.45)} M${b[0]} ${b[1]} ${tip(-0.45)}` : '')} fill="none" stroke={c}
            strokeWidth={m.width ?? 2.5} strokeDasharray={m.dash ? '6 5' : undefined} strokeLinejoin="round" strokeLinecap="round" />
        );
      })}
    </>
  );
}

export class DrawingUtil extends ShapeUtil<DrawingShape> {
  static override type = 'drawing' as const;
  static override props = { w: T.number, h: T.number, vw: T.number, vh: T.number, marks: T.arrayOf(T.jsonValue) as unknown as T.Validator<Mark[]> };
  override getDefaultProps = (): DrawingShape['props'] => ({ w: 300, h: 300, vw: 300, vh: 300, marks: [] });
  override getGeometry = (s: DrawingShape) => new Rectangle2d({ width: s.props.w, height: s.props.h, isFilled: true });
  override isAspectRatioLocked = () => true;
  override onResize = (s: DrawingShape, info: TLResizeInfo<DrawingShape>) => resizeBox(s, info);
  override component(s: DrawingShape) {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- tldraw renders this method as a component
    const dark = useIsDarkMode();
    return <SVGContainer viewBox={`0 0 ${s.props.vw} ${s.props.vh}`}><Marks marks={s.props.marks} dark={dark} /></SVGContainer>;
  }
  override toSvg = (s: DrawingShape, ctx: { isDarkMode: boolean }) => (
    <g transform={`scale(${s.props.w / s.props.vw})`}><Marks marks={s.props.marks} dark={ctx.isDarkMode} /></g>
  );
  override indicator = (s: DrawingShape) => <rect width={s.props.w} height={s.props.h} rx={6} />;
}

export const SHAPES = [EquationUtil, DrawingUtil];
