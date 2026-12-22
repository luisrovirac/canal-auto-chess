// Registro de puzzles: añade aquí cada puzzle nuevo (datos + tiempos de voz).
import p001 from '../puzzles/00001.json';
import v001 from '../puzzles/00001.voz.json';
import type { Puzzle, Voz } from './timeline';

export const PUZZLES: { puzzle: Puzzle; voz: Voz }[] = [{ puzzle: p001, voz: v001 }];
