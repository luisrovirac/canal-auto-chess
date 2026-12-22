import React from 'react';
import { Composition, Still } from 'remotion';
import { Portada, VARIANTES } from './Portada';
import { PuzzleVideo } from './Video';
import { PUZZLES } from './puzzles';
import { FPS, construir } from './timeline';

export const Root: React.FC = () => (
  <>
    {/* genéricas: el pipeline automático pasa { puzzle, voz } por inputProps, sin registrar nada en puzzles.ts */}
    <Composition
      id="puzzle"
      component={PuzzleVideo}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={1}
      defaultProps={PUZZLES[0]}
      calculateMetadata={({ props }) => ({ durationInFrames: construir(props.puzzle, props.voz).total })}
    />
    <Still id="portada" component={Portada} width={1080} height={1920} defaultProps={{ puzzle: PUZZLES[0].puzzle }} />
    {PUZZLES.map(({ puzzle, voz }) => (
      <Composition
        key={puzzle.id}
        id={`puzzle-${puzzle.id}`}
        component={PuzzleVideo}
        width={1080}
        height={1920}
        fps={FPS}
        durationInFrames={construir(puzzle, voz).total}
        defaultProps={{ puzzle, voz }}
      />
    ))}
    {/* portadas: portada-<id> (variante automática) y portada-<id>-<variante> para comparar */}
    {PUZZLES.map(({ puzzle }) => (
      <React.Fragment key={'portada' + puzzle.id}>
        <Still id={`portada-${puzzle.id}`} component={Portada} width={1080} height={1920} defaultProps={{ puzzle }} />
        {VARIANTES.map((v) => (
          <Still key={v} id={`portada-${puzzle.id}-${v}`} component={Portada} width={1080} height={1920} defaultProps={{ puzzle, variante: v }} />
        ))}
      </React.Fragment>
    ))}
  </>
);
