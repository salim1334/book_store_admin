const bcrypt = require('bcryptjs');

async function main() {
  const password = 'malik@1234';

  const hash = await bcrypt.hash(password, 12);

  console.log('New password hash:');
  console.log(hash);
}

main();
