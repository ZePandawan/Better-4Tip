// Discord doesn't tell a member's time zone, so every date typed in a command is read in this one
const TIME_ZONE = 'Europe/Paris';

const DATE_FORMAT = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/; // 31/12 or 31/12/2027
const TIME_FORMAT = /^(\d{1,2})(?::(\d{2})|\s?h\s?(\d{2})?)$/i; // 18:30, 18h30 or 18h

// What a clock in TIME_ZONE shows at this instant, as if it were UTC
function toLocalClock(instant) {
    // The Swedish format is the ISO one: 2027-12-31 18:30:00
    const text = new Date(instant).toLocaleString('sv-SE', { timeZone: TIME_ZONE });
    return Date.parse(`${text.replace(' ', 'T')}Z`);
}

// Returns the Date, or null if the text is not understood or if this date or time doesn't exist
function parseDate(dateText, timeText) {
    const dateMatch = dateText.trim().match(DATE_FORMAT);
    const timeMatch = timeText.trim().match(TIME_FORMAT);
    if (!dateMatch || !timeMatch) return null;

    const [day, month] = [Number(dateMatch[1]), Number(dateMatch[2])];
    const [hours, minutes] = [Number(timeMatch[1]), Number(timeMatch[2] ?? timeMatch[3] ?? 0)];
    if (day < 1 || day > 31 || month < 1 || month > 12 || hours > 23 || minutes > 59) return null;

    let year = Number(dateMatch[3]);
    if (!dateMatch[3]) {
        // Without a year, a day already over this year is the one of next year
        const today = new Date(toLocalClock(Date.now()));
        const isOver = month - 1 < today.getUTCMonth() || (month - 1 === today.getUTCMonth() && day < today.getUTCDate());
        year = today.getUTCFullYear() + (isOver ? 1 : 0);
    }

    // The offset is read twice, because the first reading can fall on the other side of a clock change
    const wanted = Date.UTC(year, month - 1, day, hours, minutes);
    if (new Date(wanted).getUTCDate() !== day) return null; // 31/02 would become 03/03
    let instant = wanted;
    for (let i = 0; i < 2; i++) instant = wanted - (toLocalClock(instant) - instant);

    // Differs for an hour skipped in spring, such as 2:30 when 2:00 becomes 3:00
    return toLocalClock(instant) === wanted ? new Date(instant) : null;
}

module.exports = parseDate;
