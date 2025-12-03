echo "Running NPM Audit"
npm audit --json | jq '.metadata.vulnerabilities'
if [ $(npm audit --json | jq '.metadata.vulnerabilities.critical') -gt 0 ] || [ $(npm audit --json | jq '.metadata.vulnerabilities.high') -gt 0 ]; then
    echo "NPM Vulnerabilities found!" && exit 1
else
    echo "critical & high NPM Vulnerabilities not found"
fi