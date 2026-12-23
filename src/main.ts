import "./style.css";
import { Game } from "./game/game";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const lines = document.querySelector<HTMLCanvasElement>("#speedlines")!;
const ui = document.querySelector<HTMLElement>("#ui")!;
const game = new Game(canvas, lines, ui);
void game.start();
