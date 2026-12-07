import gameData from "./game-data.mjs";
import progress from '../modules/progress-shard.mjs';

async function autocomplete(interaction) {
    let searchString;
    try {
        searchString = interaction.options.getString('name');
    } catch (getError) {
        console.error(getError);
    }
    const { lang, gameMode } = await progress.getInteractionSettings(interaction);
    let cacheKey = interaction.commandName;
    if (cacheKey === 'player') {
        const nameResults = await gameData.profiles.search(interaction.options.getString('account'), {gameMode});
        const names = [];
        for (const id in nameResults) {
            names.push({name: nameResults[id], value: id});
        }
        return names;
    }
    if (cacheKey === 'boss') {
        searchString = interaction.options.getString('boss');
    }
    if (cacheKey === 'progress' && interaction.options.getSubcommand() === 'hideout') {
        cacheKey = interaction.options.getSubcommand();
        searchString = interaction.options.getString('station');
    }
    // the parent process holds the game data, so it does the matching and returns at most 25 choices
    return gameData.autocomplete.getChoices(cacheKey, searchString, {lang, gameMode});
};

export default autocomplete;
