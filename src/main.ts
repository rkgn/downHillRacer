import "./home/home.css";
import "./style.css";
import { Game } from "./app/game";
import { initHome } from "./home/home";

const home = initHome();
const game = new Game(home);
void game.start();
