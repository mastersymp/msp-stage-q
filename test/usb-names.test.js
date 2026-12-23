'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { friendlyPortName, parseIoreg, matchUsb, windowsUsbInfo, askWindows, isBluetooth } = require('../src/usb-names');

const IOREG = `+-o ultraDMX MAX@01100000  <class IOUSBHostDevice, id 0x100000abc, registered, matched, active, busy 0 (1 ms), retain 30>
    {
      "idProduct" = 148
      "USB Product Name" = "ultraDMX MAX"
      "USB Vendor Name" = "DMXking.com"
      "idVendor" = 8137
      "USB Serial Number" = "001A19380D36"
    }

+-o USB Keyboard@01200000  <class IOUSBHostDevice>
    {
      "idProduct" = 591
      "USB Product Name" = "Apple Keyboard"
      "idVendor" = 1452
    }
`;

test('reads USB device names from ioreg', () => {
  const d = parseIoreg(IOREG);
  assert.equal(d.length, 2);
  assert.deepEqual(d[0], { product: 'ultraDMX MAX', vendor: 'DMXking.com', serial: '001A19380D36', vendorId: '1fc9', productId: '0094', ports: [] });
});

test('a usbmodem port gets its device name instead of the port id', () => {
  const port = { path: '/dev/tty.usbmodem001A19380D361', manufacturer: 'DMXking.com', vendorId: '1fc9', productId: '0094', serialNumber: '001A19380D36' };
  const usb = matchUsb(port, parseIoreg(IOREG));
  assert.equal(friendlyPortName(port, usb), 'DMXking ultraDMX MAX');
});

test('names without OS details', () => {
  assert.equal(friendlyPortName({ path: '/dev/cu.usbmodem1', vendorId: '1fc9', productId: '0094' }), 'DMXking ultraDMX MAX');
  assert.equal(friendlyPortName({ path: '/dev/cu.usbserial-EN1', manufacturer: 'ENTTEC', vendorId: '0403', productId: '6001' }), 'Enttec DMX USB Pro');
  assert.equal(friendlyPortName({ path: '/dev/cu.usbserial-A1', manufacturer: 'DMXking.com', vendorId: '0403', productId: '6001' }), 'DMXking interface');
  assert.equal(friendlyPortName({ path: '/dev/cu.usbserial-A2', manufacturer: 'FTDI', vendorId: '0403', productId: '6001' }), 'FTDI USB-DMX interface');
  assert.equal(friendlyPortName({ path: 'COM3', friendlyName: 'USB Serial Device (COM3)' }), 'USB Serial Device');
  assert.equal(friendlyPortName({ path: '/dev/cu.Bluetooth' }), '');
});

test('matches a port to its USB device through the serial port listed under it', () => {
  const out = `+-o Widget@01100000  <class IOUSBHostDevice>
    {
      "idProduct" = 1
      "USB Product Name" = "ultraDMX MAX"
      "USB Vendor Name" = "DMXking.com"
      "idVendor" = 4660
    }
    +-o IOSerialBSDClient  <class IOSerialBSDClient>
        {
          "IOCalloutDevice" = "/dev/cu.usbmodemXYZ1"
          "IODialinDevice" = "/dev/tty.usbmodemXYZ1"
        }
`;
  const devs = parseIoreg(out);
  assert.deepEqual(devs[0].ports, ['usbmodemXYZ1']);
  const port = { path: '/dev/tty.usbmodemXYZ1' };
  assert.equal(friendlyPortName(port, matchUsb(port, devs)), 'DMXking ultraDMX MAX');
});

// What Windows reports for each port.
const WIN = {
  max: { path: 'COM7', pnpId: 'USB\\VID_1FC9&PID_0094\\001A19380D36', vendorId: '1FC9', productId: '0094', manufacturer: 'Microsoft', friendlyName: 'USB Serial Device (COM7)' },
  micro: { path: 'COM8', pnpId: 'FTDIBUS\\VID_0403+PID_6001+6A1B2C3DA\\0000', vendorId: '0403', productId: '6001', manufacturer: 'FTDI', friendlyName: 'USB Serial Port (COM8)' },
  enttec: { path: 'COM9', pnpId: 'FTDIBUS\\VID_0403+PID_6001+EN123456A\\0000', vendorId: '0403', productId: '6001', manufacturer: 'FTDI', friendlyName: 'USB Serial Port (COM9)' },
  other: { path: 'COM10', pnpId: 'USB\\VID_1234&PID_0001&MI_00\\6&1', vendorId: '1234', productId: '0001', manufacturer: 'Microsoft', friendlyName: 'USB Serial Device (COM10)' },
  bluetooth: { path: 'COM5', pnpId: 'BTHENUM\\{00001101}\\7&1', manufacturer: 'Microsoft', friendlyName: 'Standard Serial over Bluetooth link (COM5)' },
};

test('Windows: interfaces go by their own name, not "USB Serial Device"', async () => {
  const names = new Map(), asked = [];
  const says = { [WIN.micro.pnpId]: 'ultraDMX Micro', [WIN.enttec.pnpId]: 'DMX USB PRO', [WIN.other.pnpId]: 'Light Box' };
  const ask = async (ids) => { asked.push(...ids); return ids.map((id) => ({ id, name: says[id] })); };
  assert.equal(await windowsUsbInfo(Object.values(WIN), ask, names), true);
  const name = (p) => friendlyPortName(p, names.get(p.pnpId));
  assert.equal(name(WIN.max), 'DMXking ultraDMX MAX');
  assert.equal(name(WIN.micro), 'DMXking ultraDMX Micro');
  assert.equal(name(WIN.enttec), 'Enttec DMX USB PRO');
  assert.equal(name(WIN.other), 'Light Box');
  assert.equal(name(WIN.bluetooth), 'Standard Serial over Bluetooth link');
  assert.deepEqual(asked, [WIN.micro.pnpId, WIN.enttec.pnpId, WIN.other.pnpId], 'only asks about USB interfaces it does not know');
  await windowsUsbInfo(Object.values(WIN), ask, names);
  assert.equal(asked.length, 3, 'asks once');
});

test('knows Bluetooth links from USB interfaces', () => {
  assert.deepEqual(Object.keys(WIN).filter((k) => isBluetooth(WIN[k])), ['bluetooth']);
  assert.equal(isBluetooth({ path: '/dev/tty.Bluetooth-Incoming-Port' }), true);
  assert.equal(isBluetooth({ path: '/dev/tty.usbmodem1' }), false);
});

test('Windows: still has a name when Windows gives no answer', async () => {
  const names = new Map();
  assert.equal(await windowsUsbInfo(Object.values(WIN), async () => [], names), false);
  assert.equal(friendlyPortName(WIN.other, names.get(WIN.other.pnpId)), 'USB Serial Device');
  assert.equal(friendlyPortName(WIN.micro, names.get(WIN.micro.pnpId)), 'FTDI USB-DMX interface');
});

test('a show saved with Windows\' own name still finds its interface on a new port', () => {
  const { DmxOutputManager } = require('../src/dmx-output');
  const ports = [{ path: 'COM5', name: 'Standard Serial over Bluetooth link', systemName: 'Standard Serial over Bluetooth link' }, { path: 'COM8', name: 'DMXking ultraDMX MAX', systemName: 'USB Serial Device' }];
  assert.equal(DmxOutputManager.findSameDevice(ports, { serialPath: 'COM7', deviceName: 'USB Serial Device' }).path, 'COM8');
});

// On a real Windows computer: the question itself works, whatever is plugged in.
test('Windows answers with a device\'s own name', { skip: process.platform !== 'win32' }, async () => {
  const { execFileSync } = require('node:child_process');
  const sh = (c) => execFileSync('powershell.exe', ['-NoProfile', '-Command', c]).toString().trim();
  const id = sh("(Get-PnpDevice -PresentOnly | Where-Object { (Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName 'DEVPKEY_Device_BusReportedDeviceDesc').Data } | Select-Object -First 1).InstanceId");
  assert.ok(id, 'a device to ask about');
  const started = Date.now();
  const [answer, none] = await askWindows([id, 'USB\\VID_0000&PID_0000\\NONE']);
  console.log('asked about', id, 'got', answer, `after ${Date.now() - started} ms`);
  assert.ok(answer, 'an answer in time');
  assert.equal(answer.id, id);
  assert.ok(answer.name);
  assert.equal(none.name, '');
});
