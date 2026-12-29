import type { ElectrobunConfig } from 'electrobun/bun';

export default {
  app: {
    name: 'DevandChess',
    identifier: 'net.devand.chess',
    version: '0.1.0-alpha.1',
    description: 'DevandChess · Local-first chess studio (Early Alpha)',
  },
  build: {
    mainProcess: 'bun',
    bun: {
      entrypoint: 'src/bun/index.ts',
    },
    win: {
      bundleCEF: false,
      defaultRenderer: 'native',
      icon: 'assets/icon.ico',
    },
    mac: {
      bundleCEF: false,
      defaultRenderer: 'native',
    },
    linux: {
      bundleCEF: false,
      defaultRenderer: 'native',
      icon: 'assets/icon-256.png',
    },
  },
  runtime: {
    activateOnLaunch: true,
    exitOnLastWindowClosed: true,
  },
  release: {
    updateAuthority: 'none',
  },
} satisfies ElectrobunConfig;
