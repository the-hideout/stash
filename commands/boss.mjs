import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';

import gameData from '../modules/game-data.mjs';
import { getFixedT, getCommandLocalizations } from '../modules/translations.mjs';
import { getTiers } from '../modules/loot-tier.mjs';
import progress from '../modules/progress-shard.mjs';

const bossDetails = [
    {
        "id": "sectantPriest",
        "details": "Sneaky bois. Cultists lurk in the shadows in groups of 3-5, waiting for a player to approach. They silently approach their enemies and stab them using either normal knives or, in case of the priests, the poisoned Cultist knife. If fired upon, the Cultists will return fire using firearms and grenades. After they attack a player with their knife, they may choose to run off into the woods again and return to the shadows.",
    },
    {
        "id": "bossKnight",
        "details": "The leader of 'The Goons'. Can spawn on many different maps.",
    },
    {
        "id": "bossGluhar",
        "details": "Glukhar and his many guards are extremely hostile. It's very unlikely to find success while fighting in any open areas. Small hallways and closed rooms are preferable. Glukhar and his guards are very accurate. Glukhar and his guards will stay near each other at all times and his guards will follow him to wherever he goes.",
    },
    {
        "id": "bossKilla",
        "details": "The true Giga Chad of Tarkov. Killa uses a light machine gun or other automatic weapon to suppress the enemy, while lurking from cover to cover, getting closer to his target for the final push. During the assault he moves in a zig-zag pattern, uses smoke and fragmentation grenades, and relentlessly suppresses enemies with automatic fire. He will follow his target large distances out of his patrol route, so be sure to run very far to get away from him if he has locked onto you.",
    },
    {
        "id": "bossBully",
        "details": "He will normally try to stay at the back of the fight and hidden from the player's view. Additionally, he never wears armor. Be careful as a player scav, as if you are at lower scav karma levels Reshala or his guards may shoot you without provocation or will shoot you if you come to close to Reshala. His guards are sometimes known to give warnings to player scavs with low karma before becoming hostile.",
    },
    {
        "id": "bossSanitar",
        "details": "When engaged in combat, he will fight alongside his fellow scavs and guards, but may often break away to heal or inject himself. He has plenty of meds, so a prolonged engagement is possible.",
    },
    {
        "id": "bossKojaniy",
        "details": "Shturman and his followers will engage the player at a long range protecting the sawmill area of the woods. They prefer to keep their distance, as they are not suited for close quarters combat.",
    },
    {
        "id": "bossTagilla",
        "details": "He is batshit insane and will attempt to hammer you down. However, if you are in a position that he cannot path-find to, such as the rafters, he will use his secondary weapon (usually a shotgun) to kill you from a distance. He's active immediately at the start of raid. The boss can set ambushes, open suppressive fire, and breach if needed.",
    },
    {
        "id": "bossZryachiy",
        "details": "Lightkeeper's cultist sniper.",
    }
];

const defaultFunction = {
    data: new SlashCommandBuilder()
        .setName('boss')
        .setDescription('Get detailed information about a boss')
        .setNameLocalizations(getCommandLocalizations('boss'))
        .setDescriptionLocalizations(getCommandLocalizations('boss_desc'))
        .addStringOption(option => option
            .setName('boss')
            .setDescription('Select a boss')
            .setNameLocalizations(getCommandLocalizations('boss'))
            .setDescriptionLocalizations(getCommandLocalizations('boss_select_desc'))
            .setRequired(true)
            .setAutocomplete(true)
        ),

    async execute(interaction) {
        await interaction.deferReply();
        const { lang, gameMode } = await progress.getInteractionSettings(interaction);
        const t = getFixedT(lang);
        const commandT = getFixedT(lang, 'command');

        const gameModeLabel = t(`Game mode: {{gameMode}}`, {gameMode: commandT(`game_mode_${gameMode}`)});

        // Get the boss name from the command interaction
        const bossId = interaction.options.getString('boss');

        // Fetch current map/boss data
        const [bosses, maps, tiers] = await Promise.all([
            gameData.bosses.getSummaries({lang}),
            gameData.maps.getSummaries({lang, gameMode}),
            getTiers(gameMode),
        ]);

        // Construct the embed
        const embed = new EmbedBuilder();

        const bossSummary = bosses.find(b => b.id === bossId) ?? bosses.find(b => b.name.toLowerCase() === bossId.toLowerCase());

        if (!bossSummary) {
            const embed = new EmbedBuilder();
            embed.setDescription(t(`Found no results for "{{searchString}}"`, {
                searchString: bossId,
            }));
            embed.setFooter({text: gameModeLabel});
            return interaction.editReply({
                embeds: [embed],
            });
        }

        // the full boss data includes its equipment and loot
        const boss = await gameData.bosses.get(bossSummary.id, {lang});
        const lootIds = [
            ...boss.equipment.flatMap(contained => [contained.item, ...contained.contains.map(part => part.item)]),
            ...boss.items.map(it => it.id),
        ];
        const items = await gameData.items.getByIds(lootIds, {lang, gameMode});

        // Add base fields to the embed
        // Construct the description with boss details
        let details = t('Unknown');
        let health = boss.health;
        const allLoot = {};
        const addLoot = (id) => {
            if (allLoot[id]) {
                return;
            }
            const item = items.find(i => i.id === id);
            if (item) {
                allLoot[item.id] = item;
            }
        };
        boss.equipment.forEach(contained => {
            addLoot(contained.item);
            for (const part of contained.contains) {
                addLoot(part.item);
            }
        });
        boss.items.forEach(it => {
            addLoot(it.id)
        });

        let loot = Object.values(allLoot).filter(item => {
            if (item.types.includes('noFlea') && !item.types.includes('ammoBox') && !item.types.includes('ammo') && !item.normalizedName.includes('christmas-tree-ornament')) {
                return true;
            }
        });
        const legendaryLoot = Object.values(allLoot).map(item => {
            if (item.types.includes('noFlea')) {
                return false;
            }
            const size = item.width * item.height;
            const sellValue = item.sellFor.reduce((bestValue, sellFor) => {
                const sellValue = Math.round(sellFor.priceRUB/size);
                if (sellValue > bestValue) {
                    bestValue = sellValue;
                }
                return bestValue;
            }, 0);
            return {
                ...item,
                sellValue
            }
        }).filter(Boolean).filter(item => item.sellValue >= tiers.legendary).sort((a, b) => b.sellValue - a.sellValue);
        for (const item of legendaryLoot) {
            if (loot.length >= 15) {
                break;
            }
            loot.push(item);
        }
        loot = loot.map(item => item.name).join(', ');
        embed.setTitle(boss.name);
        embed.setThumbnail(boss.imagePortraitLink);
        embed.setURL(`https://tarkov.dev/boss/${boss.normalizedName}`);

        for (const bossData of bossDetails) {
            if (bossData.id === boss.id) {
                details = bossData.details;
                //loot = boss.loot?.map(lootItem => items.find(i => i.id === lootItem.id)?.name).filter(Boolean).join(', ');
                break;
            }
        }
        let description = `💡 **${t('About')}:**\n`;
        description += `${details}\n\n`;
        description += `• 💚 **${t('Health')}:** ${health}\n`;
        if (loot) {
            description += `• 💎 **${t('Special Loot')}:** ${loot}\n`;
        }

        embed.setDescription(description);

        const mapEmbeds = [];
        for (const map of maps) {
            // Only use the data for the boss specified in the command
            const bossSpawn = map.bosses.find(spawn => spawn.mob === boss.id);
            if (!bossSpawn) continue;

            const mapEmbed = new EmbedBuilder();
            mapEmbed.setTitle(map.name);
            mapEmbed.setURL(`https://tarkov.dev/map/${map.normalizedName}`);
            //mapEmbed.addFields({name: 'Map', value: `${map.name} (${bossSpawn.spawnChance * 100}%)`, inline: false});

            // Join the spawn locations into a comma separated string
            const spawnLocations = bossSpawn.spawnLocations.map(spawnLocation => spawnLocation.name).join(', ');

            // Join the escort names into a comma separated string
            let escortNames = [];
            for (const escort of bossSpawn.escorts) {
                const mob = bosses.find(b => b.id === escort.mob);
                if (!mob) {
                    continue;
                }
                escortNames.push(`${mob.name} x${escort.amount[0].count}`);
            }
            escortNames = escortNames.join(', ').replaceAll(' x1', '');

            var spawnTime;
            if (bossSpawn.spawnTime === -1) {
                spawnTime = t('Raid Start');
            } else {
                spawnTime = `${bossSpawn.spawnTime} ${t('seconds')}`;
            }

            // Format the embed description body
            // var description = '';
            // description += `• **Spawn Locations**: ${spawnLocations}\n`;

            mapEmbed.addFields(
                { name: `${t('Spawn Chance')} 🎲`, value: `${bossSpawn.spawnChance * 100}%`, inline: true },
                //{ name: `${t('Spawn Locations')} 📍`, value: spawnLocations, inline: true },
                //{ name: 'Spawn Time 🕒', value: spawnTime, inline: true },
            );
            if (spawnLocations) {
                mapEmbed.addFields(
                    { name: `${t('Spawn Locations')} 📍`, value: spawnLocations, inline: true },
                );
            }
            if (escortNames) {
                mapEmbed.addFields({name: `${t('Escort')} 💂`, value: escortNames, inline: true});
            }
            mapEmbeds.push(mapEmbed);
        }
        if (mapEmbeds.length === 1) {
            embed.addFields({name: t('Map'), value: mapEmbeds[0].data.title, inline: false});
            for (const field of mapEmbeds[0].data.fields) {
                embed.addFields({name: field.name, value: field.value, inline: true});
            }
            mapEmbeds.length = 0;
            embed.setFooter({text: gameModeLabel});
        }
        
        let overflowEmbeds = [];
        if (mapEmbeds.length >= 10) {
            overflowEmbeds = mapEmbeds.slice(9);
            mapEmbeds.splice(9);
            overflowEmbeds[overflowEmbeds.length - 1].setFooter({text: gameModeLabel});
        } else if (mapEmbeds.length > 1) {
            mapEmbeds[mapEmbeds.length - 1].setFooter({text: gameModeLabel});
        }

        // Send the message
        return interaction.editReply({
            embeds: [embed, ...mapEmbeds],
        }).then(reply => {
            if (overflowEmbeds.length > 0) {
                return interaction.followUp({
                    embeds: overflowEmbeds
                })
            }
            return reply;
        });
    },
    examples: [
        '/$t(boss) Killa',
        '/$t(boss) Reshala'
    ]
};

export default defaultFunction;
