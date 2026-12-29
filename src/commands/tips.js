const { SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags, escapeMarkdown } = require("discord.js");
const currency = require("../config/currency");
const prisma = require("../services/database");
const findLoan = require("../utils/findLoan");
const { describeUnlocked } = require("../services/achievements");
const { claimDaily, getWallet, give, listWallets } = require("../services/wallet");
const writeLogs = require("../utils/writeLogs");

const COLOR = "#e8b64c";
const MAX_RANKS = 10;
const MAX_FETCHED = 100; // Discord's limit for one request
const MEDALS = ['🥇', '🥈', '🥉'];

exports.data = new SlashCommandBuilder()
    .setName(currency.plural.toLowerCase())
    .setDescription(`Gère tes ${currency.plural} : solde, cadeau du jour, dons et classement`)
    .setContexts(InteractionContextType.Guild)
    .addSubcommand(subcommand => subcommand
        .setName('solde')
        .setDescription(`Affiche le solde de ${currency.plural} d'un membre`)
        .addUserOption(option => option
            .setName('membre')
            .setDescription('Le membre à consulter (toi si vide)')))
    .addSubcommand(subcommand => subcommand
        .setName('quotidien')
        .setDescription(`Récupère ton cadeau du jour, de ${currency.dailyAmount} à ${currency.format(currency.dailyMaxAmount)} si tu reviens chaque jour`))
    .addSubcommand(subcommand => subcommand
        .setName('donner')
        .setDescription(`Donne des ${currency.plural} à un membre`)
        .addUserOption(option => option
            .setName('membre')
            .setDescription('Le membre qui les reçoit')
            .setRequired(true))
        .addIntegerOption(option => option
            .setName('montant')
            .setDescription(`Le nombre de ${currency.plural} à donner`)
            .setMinValue(1)
            .setRequired(true)))
    .addSubcommand(subcommand => subcommand
        .setName('classement')
        .setDescription('Affiche les membres les plus riches du serveur'));

const replyPrivately = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

const buildEmbed = user => new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: user.username, iconURL: user.displayAvatarURL() });

async function showBalance(interaction) {
    const user = interaction.options.getUser('membre') ?? interaction.user;
    if (user.bot) {
        await replyPrivately(interaction, `Les bots n'ont pas de ${currency.plural}.`);
        return;
    }
    const [{ balance }, loan] = await prisma.$transaction(async tx => [
        await getWallet(tx, interaction.guildId, user.id),
        await findLoan(tx, interaction.guildId, user.id),
    ]);
    const lines = [`Solde de ${user} sur ce serveur.`];
    if (loan) lines.push(`🏦 À rembourser à la banque : **${currency.format(loan.remaining)}**`);
    await interaction.reply({ embeds: [buildEmbed(user).setTitle(currency.format(balance)).setDescription(lines.join('\n'))] });
}

async function claim(interaction) {
    const { guildId, user } = interaction;
    const { amount, balance, streak, nextAmount, unlocked } = await claimDaily(guildId, user.id);
    if (amount === 0) {
        await replyPrivately(interaction, `Tu as déjà récupéré ton cadeau du jour. Le prochain, de **${currency.format(nextAmount)}**, arrive à minuit, heure de Paris. Ton solde : **${currency.format(balance)}**.`);
        return;
    }
    const lines = [
        `Cadeau du jour récupéré. Ton solde : **${currency.format(balance)}**.`,
        `🔥 Série : **${streak} jour${streak > 1 ? 's' : ''}**. Reviens demain pour **${currency.format(nextAmount)}**.`,
        describeUnlocked(unlocked),
    ];
    await interaction.reply({ embeds: [buildEmbed(user).setTitle(`+${currency.format(amount)}`).setDescription(lines.filter(Boolean).join('\n'))] });
}

async function donate(interaction) {
    const { guildId, user, options } = interaction;
    const receiver = options.getUser('membre');
    const amount = options.getInteger('montant');
    if (receiver.id === user.id) {
        await replyPrivately(interaction, `Tu ne peux pas te donner des ${currency.plural} à toi-même.`);
        return;
    }
    if (receiver.bot) {
        await replyPrivately(interaction, `Les bots n'ont pas de ${currency.plural}.`);
        return;
    }
    if (!options.getMember('membre')) {
        await replyPrivately(interaction, "Cette personne n'est pas sur le serveur.");
        return;
    }

    const { isGiven, balance, loan, unlocked, receiverUnlocked } = await give(guildId, user.id, receiver.id, amount);
    if (loan) {
        await replyPrivately(interaction, `Tu ne peux pas faire de don avec un prêt en cours : rembourse d'abord **${currency.format(loan.remaining)}** à la banque avec \`/banque rembourser\`.`);
        return;
    }
    if (!isGiven) {
        await replyPrivately(interaction, `Tu n'as pas assez pour ce don : ton solde est de **${currency.format(balance)}**.`);
        return;
    }
    const lines = [`${user} donne **${currency.format(amount)}** à ${receiver}.`];
    for (const [member, keys] of [[user, unlocked], [receiver, receiverUnlocked]]) {
        if (keys.length > 0) lines.push(`${member} · ${describeUnlocked(keys)}`);
    }
    // The mention in the message notifies the receiver, unlike one in an embed
    await interaction.reply({
        content: `${receiver}`,
        embeds: [buildEmbed(user).setTitle('🎁 Un cadeau !').setDescription(lines.join('\n'))],
        allowedMentions: { users: [receiver.id] },
    });
}

async function showRanking(interaction) {
    const { guild, guildId, user } = interaction;
    await interaction.deferReply();
    let wallets = await listWallets(guildId);

    // The members who left keep their wallet, but not their rank
    const top = wallets.slice(0, MAX_FETCHED).map(({ userId }) => userId);
    let members = null;
    try {
        if (top.length > 0) members = await guild.members.fetch({ user: top });
    } catch (error) {
        writeLogs(`WARNING /${interaction.commandName} classement: ${error.stack || error}`);
    }
    if (members) wallets = wallets.filter(({ userId }, i) => i >= MAX_FETCHED || members.has(userId));

    const describe = ({ userId, balance }, i) => {
        const name = members?.has(userId) ? escapeMarkdown(members.get(userId).displayName) : `<@${userId}>`;
        return `${MEDALS[i] ?? `**${i + 1}.**`} ${name} · **${currency.format(balance)}**`;
    };
    const lines = wallets.slice(0, MAX_RANKS).map(describe);
    const rank = wallets.findIndex(({ userId }) => userId === user.id);
    if (rank >= MAX_RANKS) lines.push('', `Ta place : ${describe(wallets[rank], rank)}`);

    const embed = new EmbedBuilder()
        .setColor(COLOR)
        .setAuthor({ name: guild.name, iconURL: guild.iconURL() ?? undefined })
        .setTitle(`🏆 Les plus riches en ${currency.plural}`)
        .setDescription(lines.join('\n') || `Personne n'a encore de ${currency.plural}. Commence avec \`/${interaction.commandName} quotidien\`.`);
    await interaction.editReply({ embeds: [embed] });
}

const SUBCOMMANDS = { solde: showBalance, quotidien: claim, donner: donate, classement: showRanking };

exports.run = async (client, interaction) => {
    try {
        await SUBCOMMANDS[interaction.options.getSubcommand()](interaction);
    } catch (error) {
        writeLogs(`ERROR /${interaction.commandName}: ${error.stack || error}`);
        const content = 'Une erreur est survenue. Le détail est dans les logs du bot.';
        if (interaction.deferred) await interaction.editReply({ content });
        else if (!interaction.replied) await replyPrivately(interaction, content);
    }
};
