import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, SlashCommandBuilder, MessageFlags } from 'discord.js';

import gameData from '../modules/game-data.mjs';
import { getFixedT, getCommandLocalizations } from '../modules/translations.mjs';
import progress from '../modules/progress-shard.mjs';

const defaultFunction = {
    data: new SlashCommandBuilder()
        .setName('goons')
        .setDescription('Check or report the location of the Goons')
        .setNameLocalizations(getCommandLocalizations('goons'))
        .setDescriptionLocalizations(getCommandLocalizations('goons_desc'))
        .addStringOption(option => option
            .setName('map')
            .setDescription('Select a map')
            .setNameLocalizations(getCommandLocalizations('map'))
            .setDescriptionLocalizations(getCommandLocalizations('goons_map_select_desc'))
            .setRequired(false)
            .setChoices(...gameData.maps.choicesGoons())
        ),

    async execute(interaction) {
        await interaction.deferReply({flags: MessageFlags.Ephemeral});
        const { lang, gameMode } = await progress.getInteractionSettings(interaction);
        const t = getFixedT(lang);
        const commandT = getFixedT(lang, 'command');
        const mapId = interaction.options.getString('map');

        if (!mapId) {
            const [maps, bosses, reports] = await Promise.all([
                gameData.maps.getSummaries({lang, gameMode}),
                gameData.bosses.getSummaries({lang, gameMode}),
                gameData.goonReports.get({gameMode})
            ]);
            const reportsEmbed = new EmbedBuilder();
            const goons = bosses.find(b => b.id === 'bossKnight');
            if (goons) {
                reportsEmbed.setThumbnail(goons.imagePortraitLink);
            }
            const gameModeLabel = t(`Game mode: {{gameMode}}`, {gameMode: commandT(`game_mode_${gameMode}`)});
            let embedTitle = t('No Recent Goons Reports');
            let embedDescription = t('When users submit reports, they will appear here');
            if (reports.length > 1) {
                embedTitle = t('Latest Goon Reports');
                embedDescription = `${reports.map(report => {
                    const map = maps.find(m => m.id === report.map);
                    if (!map) {
                        return false;
                    }
                    console.log(report.timestamp);
                    return `${map.name}: <t:${Math.round(parseInt(report.timestamp) / 1000)}:R>`;
                }).filter(Boolean).join('\n')}`;
            }
            reportsEmbed.setTitle(embedTitle);
            reportsEmbed.setDescription(embedDescription);
            reportsEmbed.setFooter({ text: gameModeLabel});
            return interaction.editReply({
                embeds: [reportsEmbed],
            });
        }

        const mapData = await gameData.maps.getSummaries(lang);
        const selectedMap = mapData.find(m => m.id === mapId);

        const confirm = new ButtonBuilder()
			.setCustomId('confirm')
			.setLabel(t('Confirm'))
			.setStyle(ButtonStyle.Primary);

		const cancel = new ButtonBuilder()
			.setCustomId('cancel')
			.setLabel(t('Cancel'))
			.setStyle(ButtonStyle.Danger);

        const row = new ActionRowBuilder()
			.addComponents(confirm, cancel);

        const buttonResponse = await interaction.editReply({
            content: t(`Are you sure you want to report the Goons on {{mapName}}? You will also submit your discord id# to guard against false reports.`, {mapName: selectedMap.name}),
            components: [row],
        });

        const collectorFilter = i => i.user.id === interaction.user.id;

        const confirmation = await buttonResponse.awaitMessageComponent({ filter: collectorFilter, time: 60_000 }).catch(error => {
            return false;
        });
        if (!confirmation) {
            return interaction.editReply({
                content: t('Confirmation not received within 1 minute, cancelling'),
                components: [],
            });
        }
        if (confirmation.customId !== 'confirm') {
            return confirmation.update({ content: t('Report cancelled'), components: [] });
        }

        try {
            const response = await fetch('https://manager.tarkov.dev/api/goons', {
                method: 'POST',
                body: JSON.stringify({
                    map: selectedMap.nameId,
                    timestamp: new Date().getTime(),
                    discordId: interaction.user.id,
                    gameMode: gameMode,
                }),
                headers: { "user-agent": "stash-tarkov-dev" },
            });

            if (!response.ok) {
                throw new Error(`${response.status} ${response.statusText}`);
            }
    
            return confirmation.update({
                content: `✅ ${t('Thank you for your report!')}`,
                components: [],
            });
        } catch (error) {
            return confirmation.update({
                content: `❌ ${t('Error submitting Goons report: {{error}}', {error: error.message})}`,
                components: [],
            });
        }
    },
    examples: [
        '/$t(goons) Woods',
        '/$t(goons)'
    ]
};

export default defaultFunction;
