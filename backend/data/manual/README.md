Manual data fallback
====================

Use this folder when an online API is unavailable, rejected, or blocked by a
network policy.

For World Bank indicators, create or edit:

    backend/data/manual/world_bank_indicators.csv

Supported simple format:

    indicator_code,indicator_name,year,value
    SP.POP.TOTL,Population total,2024,56432944

The collector also accepts normal World Bank CSV exports with columns such as
`Country Code`, `Indicator Code`, `Indicator Name`, and year columns.

How to acquire World Bank data without the API:

1. Go to https://data.worldbank.org/country/kenya
2. Search for each needed indicator code, for example `SP.POP.TOTL`.
3. Open the indicator page and use the download option, or copy the latest Kenya
   value into `world_bank_indicators.csv`.
4. Run the collector again. If the API fails, it will use this CSV.
