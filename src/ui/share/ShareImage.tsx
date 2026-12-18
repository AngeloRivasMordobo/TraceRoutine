/**
 * Draws a shared image (TR-92) from its model, shape for shape, with react-native-svg: what is on screen in the
 * preview is the view the PNG is exported from (`toDataURL` on its ref). The view box is the image's own pixels, so
 * the same drawing fills whatever size the view is laid out at.
 */
import type { Ref } from 'react';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { ActivityIcon } from '../icons';
import { font } from '../tokens';
import type { ImageModel, TextFont } from './draw';

/** The app's faces: Inter at its two weights and, for the numbers, the platform's monospace, as on screen. */
const FAMILY: Record<TextFont, string> = { regular: font.family, medium: font.medium, mono: font.mono };

export function ShareImage({ model, width, height, ref }: { model: ImageModel; width: number; height: number; ref?: Ref<Svg> }) {
  return (
    <Svg ref={ref} width={width} height={height} viewBox={`0 0 ${model.width} ${model.height}`}>
      <Rect x={0} y={0} width={model.width} height={model.height} fill={model.background} />
      {model.shapes.map((s, i) => {
        switch (s.kind) {
          case 'rect':
            return s.gradient ? (
              <G key={i}>
                <Defs>
                  <LinearGradient id={`shareFill${i}`} x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor={s.gradient[0]} />
                    <Stop offset="1" stopColor={s.gradient[1]} />
                  </LinearGradient>
                </Defs>
                <Rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} fill={`url(#shareFill${i})`} />
              </G>
            ) : (
              <Rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} fill={s.fill} />
            );
          case 'path':
            return <Path key={i} d={s.d} fill={s.fill ?? 'none'} stroke={s.stroke} strokeWidth={s.strokeWidth} strokeDasharray={s.dash ? [...s.dash] : undefined} opacity={s.opacity} />;
          case 'text':
            return (
              <SvgText key={i} x={s.x} y={s.y} fontSize={s.size} fontFamily={FAMILY[s.font]} fontWeight={s.font === 'mono' ? '500' : undefined} fill={s.fill} textAnchor={s.anchor}>
                {s.text}
              </SvgText>
            );
          case 'icon':
            // A Phosphor icon is an Svg of its own: inside a group, it is drawn where the group puts it.
            return (
              <G key={i} transform={`translate(${s.x} ${s.y})`}>
                <ActivityIcon name={s.name} color={s.color} size={s.size} />
              </G>
            );
        }
      })}
    </Svg>
  );
}
