/**
 * Lint rules for how Telic looks, so the design system is held by a check and not by a paragraph.
 * docs/DESIGN_SYSTEM.md says why. src/ui/tokens.ts and src/ui/tamagui.config.ts are the only places with raw values.
 */
const COLOUR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$|^(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\(/i;
const NAMED = new Set('black white red green blue yellow orange purple pink brown gray grey cyan magenta teal navy gold silver lime maroon olive indigo violet'.split(' '));
const COLOUR_PROP = /colou?r$|^(fill|stroke|tint|background|bg)$/i;
const TYPE_PROP = /^(fontSize|lineHeight|letterSpacing|fontFamily|fontWeight)$/;
const SPACE_PROP = /^(padding|margin)(Top|Bottom|Left|Right|Start|End|Horizontal|Vertical|Block|Inline)?$|^(p|m)[tblrxyse]?$|^(gap|rowGap|columnGap|space)$|^border(Top|Bottom)?(Left|Right|Start|End)?Radius$/;

/** The plain values a style could take: 4, -4, 'x', cond ? 4 : 8, a ?? 4, x as const. */
function values(node) {
  switch (node?.type) {
    case 'Literal':
      return [{ node, value: node.value }];
    case 'UnaryExpression':
      return node.operator === '-' && node.argument.type === 'Literal' ? [{ node, value: -node.argument.value }] : [];
    case 'TemplateLiteral':
      return [{ node, value: node.quasis[0].value.cooked ?? '' }];
    case 'ConditionalExpression':
      return [...values(node.consequent), ...values(node.alternate)];
    case 'LogicalExpression':
      return [...values(node.left), ...values(node.right)];
    case 'JSXExpressionContainer':
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
      return values(node.expression);
    default:
      return [];
  }
}

const styleRule = (description, message, bad) => ({
  meta: { type: 'problem', docs: { description }, messages: { raw: message }, schema: [] },
  create(context) {
    const check = (name, value) => {
      for (const v of values(value)) if (bad(name, v.value)) context.report({ node: v.node, messageId: 'raw', data: { name, value: String(v.value) } });
    };
    return {
      JSXAttribute: (node) => node.name.type === 'JSXIdentifier' && check(node.name.name, node.value),
      Property: (node) => !node.computed && check(node.key.name ?? String(node.key.value), node.value),
    };
  },
});

module.exports = {
  meta: { name: 'telic' },
  rules: {
    'no-raw-colour': {
      meta: { type: 'problem', docs: { description: 'Colours come from src/ui/tokens.ts' }, messages: { raw: 'Colour {{value}} is not a token. Use one from src/ui/tokens.ts.' }, schema: [] },
      create(context) {
        const report = (node, value) => context.report({ node, messageId: 'raw', data: { value } });
        const named = (name, value) => {
          if (COLOUR_PROP.test(name)) for (const v of values(value)) if (typeof v.value === 'string' && NAMED.has(v.value.toLowerCase())) report(v.node, v.value);
        };
        return {
          Literal: (node) => typeof node.value === 'string' && COLOUR.test(node.value.trim()) && report(node, node.value),
          TemplateElement: (node) => COLOUR.test((node.value.cooked ?? '').trim()) && report(node, node.value.cooked),
          JSXAttribute: (node) => node.name.type === 'JSXIdentifier' && named(node.name.name, node.value),
          Property: (node) => !node.computed && named(node.key.name ?? String(node.key.value), node.value),
        };
      },
    },
    'no-raw-type': styleRule('Text styles come from the type scale', '{{name}} {{value}} is not in the type scale. Use a text style from src/ui/kit.', (name, value) => TYPE_PROP.test(name) && (typeof value === 'number' || (typeof value === 'string' && value !== ''))),
    'no-raw-space': styleRule('Spacing and corners come from the scales', '{{name}} {{value}} is not a spacing or corner token. Use a name such as "m".', (name, value) => SPACE_PROP.test(name) && typeof value === 'number' && value !== 0),
  },
};
