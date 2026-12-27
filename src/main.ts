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
if (import.meta.env.DEV && new URLSearchParams(location.search).has("studio")) {
  const token = new URLSearchParams(location.search).get("studio")!;
  void Promise.all([import("../tools/level-studio/play"), import("../tools/level-studio/draft")])
    .then(([{ playCampaign }, { saved }]) => game.start(playCampaign(sessionStorage.getItem(token) ?? "", saved(localStorage))))
    .catch(error => { document.getElementById("boot-screen")!.textContent = "Playtest blocked. " + error; });
} else {
  void game.start();
}
