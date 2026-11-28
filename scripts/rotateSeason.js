#!/usr/bin/env node

const rankService = require('../src/services/rank.service');
const prisma = require('../src/config/prisma');

function parseDurationDays(argv = process.argv.slice(2)) {
  const index = argv.findIndex((arg) => arg === '--duration-days');
  if (index === -1) return 90;

  const value = Number(argv[index + 1]);
  if (!Number.isInteger(value) || value < 1 || value > 3650) {
    throw new Error('--duration-days must be an integer between 1 and 3650');
  }
  return value;
}

async function main(argv) {
  const durationDays = parseDurationDays(argv);
  const season = await rankService.rotateSeason({ durationDays });
  console.log(`Created active season ${season.name} (${season.id}) for ${durationDays} days.`);
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error(`Season rotation failed: ${error.message}`);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

module.exports = { parseDurationDays, main };
