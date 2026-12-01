import net from 'node:net';

const ip = process.argv[2];
if (!ip) {
  console.error('\nUsage: npm run roku:genkey -- <ROKU_TV_IP>');
  console.error('Example: npm run roku:genkey -- 172.20.10.5\n');
  process.exit(1);
}

console.log(`\nConnecting to Roku Developer Console at ${ip}:8080 ...`);

const socket = net.createConnection({ host: ip, port: 8080, timeout: 6000 });
let output = '';
let sentGenkey = false;

socket.on('connect', () => {
  console.log('Connected! Requesting new signing key (genkey)...\n');
});

socket.on('data', (chunk) => {
  const text = chunk.toString('utf8');
  output += text;
  process.stdout.write(text);

  if (!sentGenkey && output.includes('>')) {
    sentGenkey = true;
    socket.write('genkey\r\n');
  }

  if (sentGenkey && (output.includes('DevID:') || output.includes('Password:'))) {
    // Wait briefly for the rest of the key output then close cleanly
    setTimeout(() => {
      socket.end();
      console.log('\n==================================================');
      console.log('  SIGNING KEY GENERATED!');
      console.log('==================================================');
      console.log('  Save the Password & DevID printed above.');
      console.log(`  Next: open http://${ip} -> Packager -> enter that`);
      console.log('  Password, set App Name/Version, and click Package!');
      console.log('==================================================\n');
    }, 600);
  }
});

socket.on('timeout', () => {
  console.error(`\nTimed out connecting to ${ip}:8080.`);
  console.error('Make sure your PC and Roku TV are on the same hotspot/non-isolated Wi-Fi');
  console.error('and Developer Mode is enabled on the Roku TV.\n');
  socket.destroy();
  process.exit(1);
});

socket.on('error', (err) => {
  console.error(`\nCould not connect to ${ip}:8080 (${err.message}).\n`);
  process.exit(1);
});
