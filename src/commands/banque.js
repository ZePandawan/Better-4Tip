const { SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags, TimestampStyles, time } = require("discord.js");
const bank = require("../config/bank");
const currency = require("../config/currency");
const { borrow, getTotal, readLoan, repay } = require("../services/bank");
const writeLogs = require("../utils/writeLogs");

const percent = rate => `${Math.round(rate * 100)} %`;

exports.data = new SlashCommandBuilder()
    .setName('banque')
    .setDescription(`Emprunte des ${currency.plural} à la banque et rembourse-les`)
    .setContexts(InteractionContextType.Guild)
    .addSubcommand(subcommand => subcommand
        .setName('emprunter')
        .setDescription(`Emprunte des ${currency.plural}, à rendre sous ${bank.loanDays} jours avec ${percent(bank.interestRate)} d'intérêts`)
        .addIntegerOption(option => option
            .setName('montant')
            .setDescription(`Le nombre de ${currency.plural} à emprunter`)
            .setMinValue(bank.minLoan)
            .setMaxValue(bank.maxLoan)
            .setRequired(true)))
    .addSubcommand(subcommand => subcommand
        .setName('rembourser')
        .setDescription('Rembourse ton prêt, en une ou plusieurs fois')
        .addIntegerOption(option => option
            .setName('montant')
            .setDescription(`Le nombre de ${currency.plural} à rembourser (le plus possible si vide)`)
            .setMinValue(1)))
    .addSubcommand(subcommand => subcommand
        .setName('pret')
        .setDescription('Affiche ton prêt en cours et les conditions de la banque'));

const replyPrivately = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

const buildEmbed = user => new EmbedBuilder()
    .setColor("#e8b64c")
    .setAuthor({ name: user.username, iconURL: user.displayAvatarURL() });

const isLate = ({ dueAt }) => dueAt <= new Date();
const describeDate = date => `${time(date, TimestampStyles.ShortDateTime)} (${time(date, TimestampStyles.RelativeTime)})`;

const RULES = [
    `De **${bank.minLoan.toLocaleString('fr-FR')}** à **${currency.format(bank.maxLoan)}**, un seul prêt à la fois, avec **${percent(bank.interestRate)}** d'intérêts.`,
    `À rendre sous **${bank.loanDays} jours**. Les dons sont bloqués jusqu'au remboursement.`,
    `En retard, la banque se sert dans ton solde, puis recommence chaque jour en ajoutant **${percent(bank.lateRate)}** du montant emprunté (**${percent(bank.maxLateRate)}** au plus). La boutique est aussi fermée.`,
].map(rule => `- ${rule}`).join('\n');

async function takeLoan(interaction) {
    const { guildId, channelId, user, options } = interaction;
    const amount = options.getInteger('montant');
    const { loan, balance, isRefused } = await borrow({ guildId, userId: user.id, channelId, amount });
    if (isRefused) {
        await replyPrivately(interaction, `Tu as déjà un prêt : il te reste **${currency.format(loan.remaining)}** à rembourser avec \`/banque rembourser\` avant d'en prendre un autre.`);
        return;
    }
    writeLogs(`Bank: ${user.username} borrowed ${amount} on ${interaction.guild.name} (${guildId})`);
    await interaction.reply({ embeds: [buildEmbed(user)
        .setTitle(`🏦 +${currency.format(amount)}`)
        .setDescription([
            `${user} emprunte à la banque. Nouveau solde : **${currency.format(balance)}**.`,
            `À rembourser : **${currency.format(getTotal(amount))}** avant le ${describeDate(loan.dueAt)}, avec \`/banque rembourser\`.`,
            "Après cette date, la banque se servira dans ton solde. D'ici au remboursement, tu ne peux pas faire de dons.",
        ].join('\n'))] });
}

async function repayLoan(interaction) {
    const { guildId, user, options } = interaction;
    const { loan, paid, balance } = await repay(guildId, user.id, options.getInteger('montant'));
    if (!loan) {
        await replyPrivately(interaction, "Tu n'as aucun prêt à rembourser.");
        return;
    }
    if (paid === 0) {
        await replyPrivately(interaction, `Tu n'as pas assez : ton solde est de **${currency.format(balance)}** et il te reste **${currency.format(loan.remaining)}** à rembourser.`);
        return;
    }
    await interaction.reply({ embeds: [buildEmbed(user)
        .setTitle(loan.remaining === 0 ? '🏦 Prêt remboursé' : `🏦 ${currency.format(paid)} remboursé${paid >= 2 ? 's' : ''}`)
        .setDescription([
            loan.remaining === 0
                ? `${user} a rendu **${currency.format(paid)}** et ne doit plus rien à la banque.`
                : `Il reste **${currency.format(loan.remaining)}** à rembourser${isLate(loan) ? ', et le prêt est en retard' : ` avant le ${describeDate(loan.dueAt)}`}.`,
            `Solde : **${currency.format(balance)}**`,
        ].join('\n'))] });
}

async function showLoan(interaction) {
    const { guildId, user } = interaction;
    const { loan, balance } = await readLoan(guildId, user.id);
    const embed = buildEmbed(user).setTitle('🏦 Banque');
    if (!loan) {
        embed.setDescription("Tu n'as aucun prêt en cours.");
    } else {
        embed.setDescription([
            `Reste à rembourser : **${currency.format(loan.remaining)}**`,
            `Emprunté : **${currency.format(loan.borrowed)}**`,
            isLate(loan) ? `🚨 En retard depuis le ${describeDate(loan.dueAt)}` : `À rendre avant le ${describeDate(loan.dueAt)}`,
            loan.penalties > 0 && `Pénalités de retard : **${currency.format(loan.penalties)}**`,
            isLate(loan) && `Prochain prélèvement : ${time(loan.collectAt, TimestampStyles.RelativeTime)}`,
            `Solde : **${currency.format(balance)}**`,
        ].filter(Boolean).join('\n'));
    }
    embed.addFields({ name: 'Conditions', value: RULES });
    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

const SUBCOMMANDS = { emprunter: takeLoan, rembourser: repayLoan, pret: showLoan };

exports.run = async (client, interaction) => {
    try {
        await SUBCOMMANDS[interaction.options.getSubcommand()](interaction);
    } catch (error) {
        writeLogs(`ERROR /banque: ${error.stack || error}`);
        if (!interaction.replied) await replyPrivately(interaction, 'Une erreur est survenue. Le détail est dans les logs du bot.');
    }
};
