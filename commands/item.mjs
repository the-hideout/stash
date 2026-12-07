import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';

import progress from '../modules/progress-shard.mjs';
import gameData from '../modules/game-data.mjs';
import { getFixedT, getCommandLocalizations } from '../modules/translations.mjs';
import createEmbed from '../modules/create-embed.mjs';

const MAX_ITEMS = 1;

const defaultFunction = {
    data: new SlashCommandBuilder()
        .setName('item')
        .setDescription('Get price, craft, barter, etc. information about an item')
        .setNameLocalizations(getCommandLocalizations('item'))
        .setDescriptionLocalizations(getCommandLocalizations('item_desc'))
        .addStringOption(option => option
            .setName('name')
            .setDescription('Item name to search for')
            .setNameLocalizations(getCommandLocalizations('name'))
            .setDescriptionLocalizations(getCommandLocalizations('name_search_desc'))
            .setAutocomplete(true)
            .setRequired(true)
        ),

    async execute(interaction) {
        await interaction.deferReply();
        const { lang, gameMode } = await progress.getInteractionSettings(interaction);
        const locale = lang;
        const t = getFixedT(locale);
        const commandT = getFixedT(lang, 'command');
        const gameModeLabel = t(`Game mode: {{gameMode}}`, {gameMode: commandT(`game_mode_${gameMode}`)});
        // Get the search string from the user invoked command
        const searchString = interaction.options.getString('name');

        const matchedItems = await gameData.items.search(searchString, {lang, gameMode});

        if (matchedItems.length === 0) {
            const embed = new EmbedBuilder();
            embed.setDescription(t(`Found no results for "{{searchString}}"`, {
                searchString: searchString
            }));
            embed.setFooter({text: gameModeLabel});
            return interaction.editReply({
                embeds: [embed],
            });
        }

        let embeds = [];

        const prog = await progress.getProgressOrDefault(interaction.user.id);

        for (const item of matchedItems) {
            if (item.shortName?.toLowerCase() === searchString) {
                matchedItems.length = 0;
                matchedItems.push(item);
                break;
            }
        }

        const shownIds = matchedItems.slice(0, MAX_ITEMS).map(item => item.id);
        const [ barters, crafts, traders, hideout, maps ] = await Promise.all([
            gameData.barters.getForItems(shownIds, {gameMode}),
            gameData.crafts.getForItems(shownIds, {gameMode}),
            gameData.traders.getAll({lang, gameMode}),
            gameData.hideout.getAll({lang, gameMode}),
            gameData.maps.getSummaries({lang, gameMode}),
        ]);
        // the shown items plus everything their barters and crafts use
        const items = await gameData.items.getByIds([...shownIds, ...createEmbed.getRecipeItemIds([...barters, ...crafts])], {lang, gameMode});

        for (let i = 0; i < matchedItems.length; i = i + 1) {
            const item = items.find(it => it.id === matchedItems[i].id);
            const priceEmbed = await createEmbed.price(item, interaction, {items, traders, hideout, barters, crafts, interactionSettings: {lang, gameMode}, progress: prog});

            embeds.push(priceEmbed);

            const matchedBarters = barters.filter(b => b.rewardItems.some(reward => reward.item === item.id) || b.requiredItems.some(req => req.item === item.id));
            for (const barter of matchedBarters) {
                embeds.push(await createEmbed.barter(barter, interaction, {items, traders, progress: prog, interactionSettings: {lang, gameMode}}));
            }

            const matchedCrafts = crafts.filter(c => c.rewardItems.some(reward => reward.item === item.id) || c.requiredItems.some(req=> req.item === item.id));
            for (const craft of matchedCrafts) {
                embeds.push(await createEmbed.craft(craft, interaction, {items, hideout, progress: prog, interactionSettings: {lang, gameMode}}));
            }
            
            if (item.categories.some(cat => cat === '543be5e94bdc2df1348b4568')) {
                embeds.push(await createEmbed.unlockMaps(item, interaction, {maps, interactionSettings: {lang, gameMode}}));
            }

            embeds.push(await createEmbed.itemUsedInTasks(item, interaction, {interactionSettings: {lang, gameMode}}));

            if (i >= MAX_ITEMS - 1) {
                break;
            }
        }

        if (embeds.length > 10) {
            console.log(embeds[1]);
            embeds = embeds.slice(0, 10);
            console.log(embeds[1]);
        }

        return interaction.editReply({ embeds });
    },
    examples: [
        '/$t(item) LEDX'
    ]
};

export default defaultFunction;
