import { syncAllMudaosToPostgres } from "../server/mudaos/pg-sync.ts";
import { closePostgresPool } from "../server/mudaos/pg-tenant.ts";

async function main() {
  try {
    const result = await syncAllMudaosToPostgres();
    console.log(JSON.stringify(result, null, 2));
    if (!result.synced) {
      process.exitCode = 1;
    }
  } finally {
    await closePostgresPool();
  }
}

void main();
