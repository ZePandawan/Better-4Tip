const { SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags } = require("discord.js");
const currency = require("../config/currency");
const prisma = require("../services/database");
const { claimDaily, getWallet } = require("../services/wallet");
const writeLogs = require("../utils/writeLogs");

exports.data = new SlashCommandBuilder()
    .setName(currency.plural.toLowerCase())
    .setDescription(`Affiche ton solde de ${currency.plural} ou récupère ton cadeau du jour`)
    .setContexts(InteractionContextType.Guild)
    .addSubcommand(subcommand => subcommand
        .setName('solde')
        .setDescription(`Affiche le solde de ${currency.plural} d'un membre`)
        .addUserOption(option => option
            .setName('membre')
            .setDescription('Le membre à consulter (toi si vide)')))
    .addSubcommand(subcommand => subcommand
        .setName('quotidien')
        .setDescription(`Récupère tes ${currency.format(currency.dailyAmount)} du jour`));

exports.run = async (client, interaction) => {
    const { guildId, options } = interaction;
    const isDaily = options.getSubcommand() === 'quotidien';
    const user = options.getUser('membre') ?? interaction.user;

    if (user.bot) {
        await interaction.reply({ content: `Les bots n'ont pas de ${currency.plural}.`, flags: MessageFlags.Ephemeral });
        return;
    }

    let balance;
    let isGiven = false;
    try {
        if (isDaily) ({ balance, isGiven } = await claimDaily(guildId, user.id));
        else ({ balance } = await prisma.$transaction(tx => getWallet(tx, guildId, user.id)));
    } catch (error) {
        writeLogs(`ERROR /${interaction.commandName}: ${error.stack || error}`);
        await interaction.reply({
            content: "Une erreur est survenue avec la base de données. Le détail est dans les logs du bot.",
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    if (isDaily && !isGiven) {
        await interaction.reply({
            content: `Tu as déjà récupéré ton cadeau du jour. Le prochain arrive à minuit, heure de Paris. Ton solde : **${currency.format(balance)}**.`,
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    const embed = new EmbedBuilder()
        .setColor("#e8b64c")
        .setAuthor({ name: user.username, iconURL: user.displayAvatarURL() })
        .setTitle(isDaily ? `+${currency.format(currency.dailyAmount)}` : currency.format(balance))
        .setDescription(isDaily
            ? `Cadeau du jour récupéré. Ton solde : **${currency.format(balance)}**.`
            : `Solde de ${user} sur ce serveur.`);
    await interaction.reply({ embeds: [embed] });
};
