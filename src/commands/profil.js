const { SlashCommandBuilder, AttachmentBuilder, EmbedBuilder, InteractionContextType, MessageFlags } = require("discord.js");
const drawProfile = require("../profile/card");
const { getLevel, getXp, listXp } = require("../services/xp");
const formatMinutes = require("../utils/formatMinutes");
const { getRank } = require("../utils/rankMembers");
const writeLogs = require("../utils/writeLogs");

const AVATAR_TIMEOUT = 5 * 1000;

exports.data = new SlashCommandBuilder()
    .setName('profil')
    .setDescription("Affiche le niveau, l'XP et l'activité d'un membre")
    .setContexts(InteractionContextType.Guild)
    .addUserOption(option => option
        .setName('membre')
        .setDescription('Le membre à consulter (toi si vide)'));

// Returns null if the picture can't be downloaded: the profile is drawn without it
async function downloadAvatar(user) {
    try {
        const response = await fetch(user.displayAvatarURL({ extension: 'png', forceStatic: true, size: 256 }), { signal: AbortSignal.timeout(AVATAR_TIMEOUT) });
        if (!response.ok) throw new Error(`status ${response.status}`);
        return Buffer.from(await response.arrayBuffer());
    } catch (error) {
        writeLogs(`WARNING /profil: avatar of ${user.id} not downloaded: ${error}`);
        return null;
    }
}

exports.run = async (client, interaction) => {
    const { guild, guildId } = interaction;
    const user = interaction.options.getUser('membre') ?? interaction.user;
    if (user.bot) {
        await interaction.reply({ content: "Les bots ne gagnent pas d'XP.", flags: MessageFlags.Ephemeral });
        return;
    }

    await interaction.deferReply();
    try {
        const stats = await getXp(guildId, user.id);
        const [rank, avatar] = await Promise.all([
            listXp(guildId).then(rows => getRank(guild, rows, user.id)),
            downloadAvatar(user),
        ]);
        const { level, current, needed } = getLevel(stats.xp);
        const image = await drawProfile({ ...stats, level, current, needed, rank, avatar });

        const missing = (needed - current).toLocaleString('fr-FR');
        const embed = new EmbedBuilder()
            .setColor("#e8b64c")
            .setTitle('Profil')
            .setDescription(`${user} · encore **${missing} XP** avant le niveau **${level + 1}**`)
            .setImage('attachment://profil.webp');
        await interaction.editReply({
            embeds: [embed],
            files: [new AttachmentBuilder(image, {
                name: 'profil.webp',
                description: `Niveau ${level}, ${stats.xp} XP, ${rank ? `rang ${rank}` : 'non classé'}, ${stats.messages} messages, ${formatMinutes(stats.voiceMinutes)} en vocal`,
            })],
        });
    } catch (error) {
        writeLogs(`ERROR /profil: ${error.stack || error}`);
        await interaction.editReply({ content: 'Une erreur est survenue. Le détail est dans les logs du bot.' });
    }
};
