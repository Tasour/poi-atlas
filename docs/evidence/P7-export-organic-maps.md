# P7 — export Organic Maps

## L'artefact

```
$ unzip -l kml/cambodge.kmz
  7755  2026-12-10 00:00   01-Immanquables.kml
  4253  2026-12-10 00:00   02-A-voir.kml
  1880  2026-12-10 00:00   03-Si-sur-place.kml
  13888                     3 files
```

Un KML par collection : Organic Maps crée une liste par KML interne, donc un seul import suffit.

## La structure, extraite de l'artefact

```xml
<Document>
  <name>Immanquables</name>
  <ExtendedData>
    <mwm:name><mwm:lang code="default">Immanquables</mwm:lang></mwm:name>
  </ExtendedData>
  <Style id="placemark-red">
    <IconStyle>
      <color>FF231BE5</color>
      <Icon><href>https://omaps.app/placemarks/placemark-red.png</href></Icon>
    </IconStyle>
  </Style>
  <Placemark>
    <name>A · Angkor Vat</name>
    <styleUrl>#placemark-red</styleUrl>
    <description><![CDATA[…résumé, tier, pratique, verbatim…]]></description>
    …
  </Placemark>
</Document>
```

## D'où vient cette structure

Du **code source d'Organic Maps**, pas d'une supposition : `libs/kml/serdes.cpp`
(`SaveStyle`, `GetStyleForPredefinedColor`, `SaveColorToABGR`, et la lecture de
`Document > ExtendedData > mwm:name > mwm:lang`). Le format `<color>` y est en **AABBGGRR**,
et l'icône pointe vers `https://omaps.app/placemarks/placemark-<couleur>.png`.

## Ce qui manque

**Aucun import réel sur appareil.** La preuve exigée par le plan (capture des collections et des
couleurs après import dans Organic Maps) n'a pas pu être produite : l'application est mobile.
Ce qui est vérifié ici, ce sont les tests de contrat sur l'artefact livré :

- une liste par tier, nommée et bien formée ;
- un `mwm:name` lisible par OM dans chaque liste ;
- une couleur déclarée par tier, référencée par **tous** les marqueurs (aucun pin sans style) ;
- une description exploitable pour chaque marqueur, dont au moins cinq riches (résumé Wikipédia).

Le point restant est noté dans l'ADR-0004, section « Ce qui n'a pas été vérifié ».
