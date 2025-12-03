module.exports = {
	plugins: [],
	parserOptions: {
		sourceType: 'module',
	},
	env: {
		es6: true,
		node: true,
		mocha: true,
		jest: true,
	},
	extends: 'eslint:recommended',
	parser: 'babel-eslint',
	rules: {
		'no-console': ['error'],
		indent: ['warn', 'tab'],
		'linebreak-style': [
			'error',
			process.platform === 'win64' ? 'windows' : 'unix',
		],
		quotes: ['warn', 'single'],
		semi: ['error', 'always'],
	},
	overrides: [
		{
			files: ['tests/**/*.js'],
			rules: {
				'no-console': 'off',
			},
		},
	],
};
