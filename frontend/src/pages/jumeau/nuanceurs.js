// Nuanceurs d'un jumeau numérique : lumière déclarée par la scène, ombres au pied des meubles, puis ombre des creux d'après la profondeur.
// Les couleurs sont traitées telles qu'affichées (sRVB), comme dans la maquette de référence.
export const MAX = { sources: 8, axes: 2, bandes: 6, contacts: 12 };

export const SOMMETS = `
#ifdef USE_COLOR_ALPHA
#define TEINTE color.rgb
#elif defined( USE_COLOR )
#define TEINTE color
#else
#define TEINTE vec3( 1.0 )
#endif
varying vec3 vLocal; varying vec3 vVue; varying vec2 vUv2; varying vec3 vTeinte;
vec3 versSrvb( vec3 c ) { return mix( c * 12.92, 1.055 * pow( max( c, vec3( 1e-5 ) ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }
void main() {
  vec4 m = modelMatrix * vec4( position, 1.0 ); vLocal = m.xyz; vUv2 = uv; vTeinte = versSrvb( TEINTE );
  vec4 v = viewMatrix * m; vVue = v.xyz; gl_Position = projectionMatrix * v;
}`;

export const SURFACE = `
varying vec3 vLocal; varying vec3 vVue; varying vec2 vUv2; varying vec3 vTeinte;
uniform sampler2D map; uniform vec3 uCouleur; uniform vec3 uEtat;
uniform bool uImage, uBrut, uSol, uFixe, uScan; uniform float uBrillance, uCoupe;
uniform vec4 uAmbiance; // ambiance, montée avec la hauteur, éclat
uniform vec4 uAxes[ ${MAX.axes} ]; uniform int uNbAxes; // axe (0 : x, 1 : z), position, portée, gain
uniform vec4 uSources[ ${MAX.sources} ]; uniform vec4 uTeintes[ ${MAX.sources} ]; uniform int uNbSources; // x, z, gain, chute ; teinte, base
uniform vec4 uBandes[ ${MAX.bandes} ]; uniform vec4 uZones[ ${MAX.bandes} ]; uniform int uNbBandes;
uniform vec4 uContacts[ ${MAX.contacts} ]; uniform vec2 uOmbres[ ${MAX.contacts} ]; uniform int uNbContacts;
void main() {
  if ( vLocal.y > uCoupe ) discard;
  vec3 c = uFixe ? uEtat : vTeinte * uCouleur * ( uImage ? texture2D( map, vUv2 ).rgb : vec3( 1.0 ) );
  vec3 n = normalize( cross( dFdx( vVue ), dFdy( vVue ) ) );
  if ( uScan ) { gl_FragColor = vec4( c * ( 0.72 + 0.28 * abs( -0.35 * n.x + 0.68 * n.y + 0.62 * n.z ) ), 1.0 ); return; }
  float clair = abs( -0.31 * n.x + 0.56 * n.y + 0.765 * n.z );
  float ombre = uBrut ? 1.0 : 0.685 + 0.34 * clair;
  float eclat = uBrillance * ( 54.0 * pow( clair, 9.0 ) + 21.0 * ( 1.0 - abs( n.z ) ) ) / 255.0 * uAmbiance.z;
  vec3 l = vec3( uAmbiance.x + uAmbiance.y * vLocal.y );
  for ( int i = 0; i < uNbAxes; i ++ ) l += uAxes[ i ].w * max( 0.0, 1.0 - abs( ( uAxes[ i ].x < 0.5 ? vLocal.x : vLocal.z ) - uAxes[ i ].y ) / uAxes[ i ].z );
  for ( int i = 0; i < uNbSources; i ++ ) { vec2 e = vLocal.xz - uSources[ i ].xy; l += uTeintes[ i ].xyz * ( uTeintes[ i ].w + uSources[ i ].z / ( 1.0 + uSources[ i ].w * dot( e, e ) ) ); }
  if ( uSol ) {
    for ( int i = 0; i < uNbContacts; i ++ ) { vec2 e = max( vec2( 0.0 ), abs( vLocal.xz - uContacts[ i ].xy ) - uContacts[ i ].zw ); l *= 1.0 - uOmbres[ i ].x / ( 1.0 + uOmbres[ i ].y * dot( e, e ) ); }
  } else {
    for ( int i = 0; i < uNbBandes; i ++ ) {
      vec4 b = uBandes[ i ], z = uZones[ i ];
      if ( vLocal.x < z.x || vLocal.z < z.y || vLocal.x > z.z || vLocal.z > z.w || vLocal.y < b.x || vLocal.y > b.y ) continue;
      l *= mix( b.z, b.w, ( vLocal.y - b.x ) / ( b.y - b.x ) );
    }
  }
  gl_FragColor = vec4( clamp( ombre * ( c * l + eclat ), 0.0, 1.0 ), 1.0 );
}`;

export const PLEIN = 'varying vec2 vUv2; void main() { vUv2 = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
// Creux : un point plus proche dans un rayon de 16 cm assombrit celui-ci ; au-delà de 73 cm c'est un autre plan, sans effet.
// Trois rayons et huit directions comme la maquette ; quatre lectures voisines par direction adoucissent les marches.
export const CREUX = `
varying vec2 vUv2; uniform sampler2D tImage, tProfondeur; uniform vec2 uPas; uniform float uPortee, uForce;
void main() {
  vec4 c = texture2D( tImage, vUv2 );
  float o = 0.0;
  if ( uForce > 0.0 && c.a > 0.0 ) {
    float d0 = texture2D( tProfondeur, vUv2 ).x;
    if ( d0 < 1.0 ) for ( int r = 0; r < 3; r ++ ) {
      float a = r == 0 ? 0.035 : r == 1 ? 0.082 : 0.16;
      for ( int k = 0; k < 8; k ++ ) {
        vec2 q = vec2( k < 3 ? 1.0 : k < 5 ? 0.0 : -1.0, k == 0 || k == 3 || k == 5 ? 1.0 : k == 1 || k == 6 ? 0.0 : -1.0 );
        for ( int j = 0; j < 4; j ++ ) {
          vec2 g = vec2( j < 2 ? -0.17 : 0.17, j == 0 || j == 3 ? -0.17 : 0.17 );
          float e = ( d0 - texture2D( tProfondeur, vUv2 + ( q + g ) * uPas * a ).x ) * uPortee;
          o += smoothstep( 0.025, 0.065, e ) * max( 0.0, 1.0 - e / 0.73 );
        }
      }
    }
  }
  gl_FragColor = vec4( c.rgb * ( 1.0 - min( 0.72, o * 0.00975 * uForce ) ), c.a );
}`;
