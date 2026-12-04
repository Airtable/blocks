const {execSync} = require('child_process');
const readline = require('readline');
const path = require('path');
const fs = require('fs');

const RELEASE_BRANCH = 'main';
const NPM_DIST_TAG = 'v3-latest';

function execCommand(command) {
    try {
        return execSync(command, {encoding: 'utf8'}).trim();
    } catch (error) {
        error.message = `Error executing command: ${command}\n${error.message}`;
        throw error;
    }
}

function tryExecCommand(command) {
    try {
        return execSync(command, {encoding: 'utf8'}).trim();
    } catch (error) {
        console.error(`Error executing command: ${command}`);
        console.error(error.message);
        return null;
    }
}

function checkReleaseBranch() {
    const currentBranch = execCommand('git rev-parse --abbrev-ref HEAD');
    if (currentBranch !== RELEASE_BRANCH) {
        console.error(`❌ Error: Must be on the ${RELEASE_BRANCH} branch to release`);
        console.error(`You're currently on '${currentBranch}'.`);
        process.exit(1);
    }
}

function checkUncommittedChanges() {
    const status = execCommand('git status --porcelain');
    if (status) {
        console.error('❌ Error: There are uncommitted changes in the working tree');
        process.exit(1);
    }
}

function checkRemoteSync() {
    execCommand('git fetch origin');
    const remoteBranch = execCommand(`git branch --remotes --list "origin/${RELEASE_BRANCH}"`);
    if (!remoteBranch) {
        console.log(`origin/${RELEASE_BRANCH} does not exist yet; the release will create it.`);
        return;
    }

    const localHead = execCommand('git rev-parse HEAD');
    const remoteHead = execCommand(`git rev-parse "origin/${RELEASE_BRANCH}"`);

    if (localHead !== remoteHead) {
        console.error(
            `❌ Error: Local ${RELEASE_BRANCH} branch is not in sync with origin/${RELEASE_BRANCH}`,
        );
        console.error(`     Local: ${localHead}`);
        console.error(`    Remote: ${remoteHead}`);
        process.exit(1);
    }
}

function readPackageJson() {
    const packageJsonPath = path.join(__dirname, '..', 'package.json');
    return {
        packageJsonPath,
        packageJson: JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')),
    };
}

function parseVersion(versionString) {
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(versionString);
    if (!match) {
        console.error(`❌ Error: Unsupported package version '${versionString}'`);
        console.error('Expected a plain x.y.z version.');
        process.exit(1);
    }
    return {
        major: Number(match[1]),
        minor: Number(match[2]),
        patch: Number(match[3]),
    };
}

/**
 * Returns the next 3.x version. The v3 branch may still be based on a 1.x
 * version, in which case the first release is 3.0.0 whichever bump is chosen.
 */
function getNextVersion(currentVersion, releaseType) {
    const {major, minor, patch} = parseVersion(currentVersion);

    if (major < 3) {
        return '3.0.0';
    }
    if (major > 3) {
        console.error(`❌ Error: The v3 branch can only release 3.x versions`);
        console.error(`Current version is ${currentVersion}.`);
        process.exit(1);
    }
    if (releaseType === 'minor') {
        return `${major}.${minor + 1}.0`;
    }
    return `${major}.${minor}.${patch + 1}`;
}

/**
 * Prompts the user with a y/n question, and resolves if the user answers 'y'.
 */
function promptUser(rl, questionString) {
    return new Promise((resolve) => {
        rl.question(questionString, (answer) => {
            resolve(answer.toLowerCase() === 'y');
        });
    });
}

function promptReleaseType(rl) {
    return new Promise((resolve) => {
        function ask() {
            rl.question('Release type — (m)inor or (p)atch? ', (answer) => {
                const normalized = answer.trim().toLowerCase();
                if (normalized === 'm' || normalized === 'minor') {
                    resolve('minor');
                } else if (normalized === 'p' || normalized === 'patch') {
                    resolve('patch');
                } else {
                    console.log('Please answer "m" for minor or "p" for patch.');
                    ask();
                }
            });
        }
        ask();
    });
}

function updatePackageJsonVersion(versionString) {
    const {packageJsonPath, packageJson} = readPackageJson();
    const originalVersion = packageJson.version;

    packageJson.version = versionString;
    fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 4) + '\n');

    return originalVersion;
}

function restorePackageJsonVersion(originalVersion) {
    const {packageJsonPath, packageJson} = readPackageJson();

    packageJson.version = originalVersion;
    fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 4) + '\n');
}

/**
 * Does a "test run" of modifying package.json and restoring it.
 */
function verifyPackageJsonModification(versionString) {
    // Update and then restore and make sure it doesn't result in any unexpected changes
    restorePackageJsonVersion(updatePackageJsonVersion(versionString));
    // Verify there are no uncommitted changes after the modification and restoration
    const statusAfterRestore = execCommand('git status --porcelain');
    if (statusAfterRestore) {
        console.error('❌ Error: Package.json modification resulted in unexpected changes');
        console.error('Changes detected:');
        console.error(statusAfterRestore);
        process.exit(1);
    }
}

/**
 * Verifies that the current working directory is packages/sdk
 */
function verifyWorkingDirectory() {
    const expectedDir = path.join(__dirname, '..');
    const currentDir = process.cwd();

    if (currentDir !== expectedDir) {
        console.error('❌ Error: Script must be run from the packages/sdk directory');
        console.error(`Current directory: ${currentDir}`);
        console.error(`Expected directory: ${expectedDir}`);
        console.error('\nPlease run this script with `yarn workspace @airtable/blocks release`');
        process.exit(1);
    }
}

/**
 * Checks if a git tag with this tagName already exists.
 */
function checkGitTag(tagName) {
    // git tag --list returns matching tag names, empty string if none exist
    const existingTag = execCommand(`git tag --list "${tagName}"`).trim();
    if (existingTag) {
        console.error(`❌ Error: Git tag ${tagName} already exists`);
        process.exit(1);
    }
}

function getNpmOtp(rl) {
    return new Promise((resolve) => {
        rl.question('Enter npm one-time password: ', (answer) => {
            resolve(answer.trim());
        });
    });
}

function getMirrorBranch() {
    const mirrorConfigPath = path.join(__dirname, '..', 'git-mirror.json');
    const mirrorConfig = JSON.parse(fs.readFileSync(mirrorConfigPath, 'utf8'));
    return mirrorConfig.branch;
}

async function main() {
    let originalVersion = null;
    let gitTagName = null;
    let releaseCommitCreated = false;
    let releaseTagCreated = false;
    let publishAttempted = false;
    let releasePublished = false;
    let releasePushed = false;

    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
    });

    try {
        console.log('Checking prerequisites...');
        verifyWorkingDirectory();
        checkReleaseBranch();
        checkUncommittedChanges();
        checkRemoteSync();

        const {packageJson} = readPackageJson();
        const currentVersion = packageJson.version;
        console.log(`Current version: ${currentVersion}`);

        const releaseType = await promptReleaseType(rl);
        const versionString = getNextVersion(currentVersion, releaseType);

        if (parseVersion(currentVersion).major < 3) {
            console.log(
                `This branch has not released a 3.x version yet, so the release will be ${versionString}.`,
            );
        }

        const confirmed = await promptUser(
            rl,
            `Version string will be: ${versionString}\nDoes this look good? (y/n): `,
        );
        if (!confirmed) {
            console.log('Release cancelled by user');
            process.exit(0);
        }

        // Verify that the git tag doesn't already exist
        gitTagName = `@airtable/blocks@${versionString}`;
        checkGitTag(gitTagName);

        verifyPackageJsonModification(versionString);

        // Update package.json with the new version
        originalVersion = updatePackageJsonVersion(versionString);

        console.log('Building and testing...');
        execCommand('yarn build');
        execCommand('yarn test');
        execCommand('rm -rf dist/types/{stories,test}');

        const npmRegistry = 'https://registry.npmjs.org/';
        console.log('Performing dry run of npm publish...');
        const dryRunOutput = execCommand(
            `npm publish --dry-run --tag ${NPM_DIST_TAG} --registry ${npmRegistry}`,
        );
        console.log('\nDry run output:');
        console.log(dryRunOutput);

        const publishConfirmed = await promptUser(rl, 'Does the dry run output look good? (y/n): ');
        if (!publishConfirmed) {
            console.log('Publish cancelled by user');
            restorePackageJsonVersion(originalVersion);
            process.exit(0);
        }

        const otp = await getNpmOtp(rl);

        console.log('Updating changelog...');
        execCommand(
            "yarn run changelog-publish --github-repo-url='https://github.com/airtable/blocks' --git-tag-prefix='@airtable/blocks@'",
        );

        console.log('Committing version bump and changelog, and creating git tag...');
        execCommand('git add package.json CHANGELOG.md');
        execCommand(`git commit -m "Release ${gitTagName}"`);
        releaseCommitCreated = true;
        execCommand(`git tag ${gitTagName}`);
        releaseTagCreated = true;
        console.log(`✅ Created git tag ${gitTagName}`);

        console.log('Publishing to NPM...');
        publishAttempted = true;
        execCommand(`npm publish --tag ${NPM_DIST_TAG} --registry ${npmRegistry} --otp ${otp}`);
        releasePublished = true;
        console.log(
            `✅ Published @airtable/blocks@${versionString} to NPM with the ${NPM_DIST_TAG} tag`,
        );

        console.log('Pushing release commit and tag...');
        execCommand(
            `git push origin "HEAD:refs/heads/${RELEASE_BRANCH}" "refs/tags/${gitTagName}"`,
        );
        releasePushed = true;
        console.log(`✅ Pushed ${RELEASE_BRANCH} and ${gitTagName}`);

        const mirrorBranch = getMirrorBranch();
        console.log('Running git mirror sync...');
        execCommand(`../../tools/git-mirror/bin/git-mirror sync ${gitTagName}`);
        console.log(`✅ Mirrored ${gitTagName} to the public repo's ${mirrorBranch} branch`);

        console.log('** IMPORTANT **');
        console.log(
            `latest still points at the previous version. Test this release with \`npm install @airtable/blocks@${versionString}\`, then move latest once it looks good:`,
        );
        console.log(`  npm dist-tag add @airtable/blocks@${versionString} latest`);
    } catch (error) {
        console.error('Error during release process:', error);

        if (releaseCommitCreated && !publishAttempted && !releasePushed) {
            // Nothing was published or pushed, so undo the local release commit and tag.
            console.error('Rolling back the local release commit...');
            if (releaseTagCreated) {
                tryExecCommand(`git tag -d "${gitTagName}"`);
            }
            tryExecCommand('git reset --hard HEAD^');
        } else if (releaseCommitCreated) {
            console.error(`The release commit and tag ${gitTagName} are still present locally.`);
            if (releasePushed) {
                console.error('The release was pushed; re-run the git mirror sync manually.');
            } else if (releasePublished) {
                console.error(
                    'The package was published to npm; push the commit and tag manually.',
                );
            } else {
                console.error('The npm publish was attempted but did not complete.');
                console.error('Check npm, then push or reset the commit manually before retrying.');
            }
        } else if (originalVersion) {
            // Restore package.json and CHANGELOG.md if we modified them but did not commit.
            restorePackageJsonVersion(originalVersion);
            tryExecCommand('git checkout -- CHANGELOG.md');
        }
        process.exit(1);
    } finally {
        rl.close();
    }
}

main();
