# Roam Things

Inspect every entry in Global and clean up entries left behind after their plugin is uninstalled.

## Entries settings row

The plugin adds an **Entries** row under Global's Things list (owner only) that opens a management page. It lists entries whose plugin is no longer installed and lets the owner remove one or all of them. Other entries stay listed for reference and open their own Settings face.

## Row menu

On an entry left behind by an uninstalled plugin (a fixed seeded entry), the row's ⋯ menu gains **Delete** next to **Rename**. Removing the entry deletes its record from Pi; if the plugin is installed or turned on again later, its seeded entry is created again.

## Install

```sh
pi-roam plugin install /path/to/pi-roam-plugins/packages/roam-things
```

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
```
