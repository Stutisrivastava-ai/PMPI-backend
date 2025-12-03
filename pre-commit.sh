#!/bin/bash

# Get the current branch name
current_branch=$(git rev-parse --abbrev-ref HEAD)

# Check if the branch is master
if [[ $current_branch == "master" || $current_branch == "dev" ]]; then
    echo "Error: Direct commits and push to master branch are not allowed"
    exit 1
fi

# Define the pattern you want to check against
branch_pattern='^wmp-pmpi-[0-9]{1,4}\/[a-zA-Z0-9_\-]+$'

# Check if the branch name matches the pattern
if [[ ! "$current_branch" =~ $branch_pattern ]]; then
    echo "Error: Branch name '$current_branch' does not match the required pattern i.e: '$branch_pattern'"
    exit 1
fi