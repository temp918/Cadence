# Geography data sources

`node build/geo.js` builds `ui/renderer/geo/` from these files, saved in `build/.cache/`:

| File | Source | License |
|---|---|---|
| `ne_10m_admin_0_countries.geojson` | Natural Earth 1:10m Admin 0 countries, https://github.com/nvkelso/natural-earth-vector (geojson/) | Public domain |
| `ne_10m_admin_0_countries_ukr.geojson` | Natural Earth 1:10m countries, Ukraine point of view. Used only for Russia and Ukraine, so Crimea is shown as part of Ukraine, as the UN recognises it | Public domain |
| `ne_10m_populated_places_simple.geojson` | Natural Earth 1:10m populated places (capital coordinates, biggest city in each area code) | Public domain |
| `ne_10m_admin_1_states_provinces.geojson` | Natural Earth 1:10m Admin 1 states and provinces (China's provinces, autonomous regions and municipalities; `build/geo-china.js`) | Public domain |
| `ne_10m_populated_places.geojson` | Natural Earth 1:10m populated places, full version (Wikidata ids of the capitals, used only to check the Chinese names) | Public domain |
| `zh/geo-wikidata.json` | Wikidata labels in Chinese (zh-cn) of the countries, capitals, states and provinces, used only by `build/geo-zh-check.js` to check the Chinese names | CC0 |
| `states5m.zip` | US Census Bureau cartographic boundary file `cb_2023_us_state_5m` | Public domain (US government work) |
| `area-codes.geojson` | https://github.com/1ec5/nanp-boundaries, area code boundaries from the UCLA Geoportal (2015) | Public domain |
| `npa_report.csv` | NANPA NPA database, https://reports.nanpa.com/public/npa_report.csv (which codes are in service, their states and overlays) | Public information |
| `stateflags/*.svg` | US state flags from Wikimedia Commons (`Special:FilePath/Flag_of_<State>.svg`) | Public domain |
| country flags | `flag-icons` npm package (`flags/4x3`) | MIT |

The places in the games are the 193 UN member states, the two UN observer states (Vatican City and
Palestine), and Kosovo, Taiwan and Western Sahara (`build/geo-countries.js`). Area codes added after
2015 that overlay an older code use the older code's area. Population figures are Natural Earth's
estimates (mostly 2019). Areas are measured from the map shapes, so they include lakes.

The China map shows the provincial-level divisions the People's Republic of China administers: 22 provinces,
5 autonomous regions, 4 municipalities and the special administrative regions of Hong Kong and Macau.
Taiwan is drawn as a neighbour and isn't asked about, the same as on the world map. Capitals are the
provincial capitals (municipalities and the two SARs have none to ask).

The Chinese names (`build/geo-zh.js`, and the province table in `build/geo-china.js`) are the forms used in
mainland China (Xinhua and the Ministry of Foreign Affairs), written by hand with their pinyin, checked
character by character against CC-CEDICT's readings (CC BY-SA 4.0) and compared with Wikidata's zh-cn labels.
