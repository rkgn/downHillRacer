import "./shared/tokens.css";
import "./home/home.css";
import "./home/garage.css";
import "./style.css";
import "./race/results.css";
import { Game } from "./app/game";
import { homeStateFromSave, initHome } from "./home/home";
import { defaultSave } from "./persistence/save";

const home = initHome(homeStateFromSave(defaultSave()));
const game = new Game(home);
void game.start();
